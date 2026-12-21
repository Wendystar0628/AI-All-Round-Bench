/* 属性面板：按图层类型显示可编辑属性；关键帧开关、表达式编辑、蒙版、效果、内容项、动画器、图钉、变形、粒子、音色 */
(function () {
  'use strict';
  const AE = window.AE, M = AE.Model, U = AE.U, A = AE.App, UI = AE.UI, el = UI.el, N = AE.Nodes, P = AE.Path;
  const PR = (AE.Props = {});
  let body, updaters = [];
  const scanCache = new Map();

  /* ---------- 属性枚举与标签 ---------- */
  function scan(obj, prefix, out, top) {
    if (M.isProp(obj)) { if ((obj.keys && obj.keys.length) || (obj.exprOn && obj.expr)) out.push(prefix); return; }
    if (!obj || typeof obj !== 'object') return;
    if (Array.isArray(obj)) { obj.forEach((v, i) => scan(v, prefix + '.' + i, out, false)); return; }
    for (const k in obj) {
      if (top && (k === 'transform' || k === 'parent' || k === 'nodes' || k === 'matte')) continue;
      if (k === 'id' || k === 'events' || k === 'bursts') continue;
      scan(obj[k], (prefix ? prefix + '.' : '') + k, out, false);
    }
  }
  PR.label = (L, path) => {
    const seg = path.split('.');
    if (seg[0] === 'transform') return UI.label(path);
    if (seg[0] === 'shape') { const it = L.shape.contents[+seg[2]]; return (it ? it.name : '内容') + ' · ' + UI.label(seg.slice(3).join('.')); }
    if (seg[0] === 'effects') { const fx = L.effects[+seg[1]]; return (fx ? fx.name : '效果') + ' · ' + UI.label(seg.slice(3).join('.')); }
    if (seg[0] === 'geo' && seg[1] === 'deform' && seg[2] === 'pins') return (L.geo.deform.pins[+seg[3]].name || '图钉') + ' · ' + UI.label(seg.slice(4).join('.'));
    if (seg[0] === 'geo' && seg[1] === 'deform' && seg[2] === 'stack') return (L.geo.deform.stack[+seg[3]].name) + ' · ' + UI.label(seg.slice(4).join('.'));
    if (seg[0] === 'masks') return '蒙版 ' + (+seg[1] + 1) + ' · ' + UI.label(seg.slice(2).join('.'));
    if (seg[0] === 'text' && seg[1] === 'animators') return '动画器 ' + (+seg[2] + 1) + ' · ' + UI.label(seg.slice(3).join('.'));
    if (seg[0] === 'particle' && seg[1] === 'emitters') return '发射器 ' + (+seg[2] + 1) + ' · ' + UI.label(seg.slice(3).join('.'));
    if (seg[0] === 'particle' && seg[1] === 'forces') return '力场 ' + (+seg[2] + 1) + ' · ' + UI.label(seg.slice(3).join('.'));
    if (seg[0] === 'sound' && seg[1] === 'voices') return '音色 ' + (+seg[2] + 1) + ' · ' + UI.label(seg.slice(3).join('.'));
    if (seg[0] === 'nodes') { const n = L.nodes.nodes[+seg[2]]; return (n ? n.name : '节点') + ' · ' + UI.label(seg.slice(4).join('.')); }
    if (seg[0] === 'geo' && seg[1] === 'source') return '源 · ' + UI.label(seg.slice(2).join('.'));
    return UI.label(path);
  };
  // 时间轴展开时显示的属性：变换属性 + 所有带关键帧/表达式的属性
  PR.timelineProps = (L) => {
    let c = scanCache.get(L);
    if (c && c.stamp === M.stamp()) return c.list;
    const out = [];
    for (const p of ['anchor', 'position', 'scale', 'rotation'].concat(L.is3D ? ['rotX', 'rotY'] : []).concat(['opacity'])) out.push({ path: 'transform.' + p, label: UI.label('transform.' + p) });
    const found = [];
    scan(L, '', found, true);
    for (const p of found) out.push({ path: p, label: PR.label(L, p) });
    c = { stamp: M.stamp(), list: out };
    scanCache.set(L, c);
    return out;
  };

  /* ---------- 面板骨架 ---------- */
  PR.init = () => {
    body = document.getElementById('props-body');
    A.on('select', rebuild); A.on('project', rebuild); A.on('change', refresh); A.on('time', refresh);
    A.on('editText', () => { const ta = body.querySelector('[data-text]'); if (ta) { ta.focus(); ta.select(); } });
    rebuild();
  };
  function refresh() { for (const u of updaters) u(); }
  PR.rebuild = rebuild;
  function rebuild() {
    if (!body) return;
    body.textContent = ''; updaters = [];
    const L = A.layer(), c = A.comp();
    if (!L) {
      const box = el('div', { class: 'empty' }, [el('div', { text: A.sel.length ? '（多选）' : '未选中图层', style: { marginBottom: '10px' } })]);
      const g = el('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '6px', justifyContent: 'center' } });
      for (const [type, name] of [['shape', '形状'], ['text', '文字'], ['geo', '三维几何'], ['null', '空对象'], ['camera', '摄像机'], ['light', '灯光'], ['particle', '粒子'], ['sound', '音色'], ['adjust', '调整层']]) g.appendChild(el('button', { class: 'btn sm', text: '+ ' + name, onclick: () => A.addLayer(type) }));
      box.appendChild(g);
      if (c) box.appendChild(el('div', { class: 'note', style: { marginTop: '12px' }, text: '合成 ' + c.name + '：' + c.width + '×' + c.height + '，' + c.fps + ' 帧/秒，' + c.duration + ' 秒' }));
      body.appendChild(box);
      return;
    }
    // 图层头
    const head = el('div', { class: 'row head' });
    const nameIn = el('input', { class: 'txt', value: L.name, spellcheck: 'false' });
    nameIn.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') nameIn.blur(); });
    nameIn.addEventListener('change', () => { const v = nameIn.value.trim(); if (v && v !== L.name) { A.edit('重命名图层', () => { L.name = v; }); A.emit('project'); } });
    head.append(UI.typeIcon(L.type), nameIn, el('span', { class: 'chip', text: M.TYPE_NAMES[L.type] }));
    body.appendChild(head);
    const info = el('div', { class: 'row' });
    const inF = UI.num({ value: L.in, step: 1 / c.fps, digits: 3, min: 0, max: L.out - 1 / c.fps, onBegin: A.begin, onEnd: () => A.commit('入点'), onInput: (v) => { L.in = v; A.changed('prop'); }});
    const outF = UI.num({ value: L.out, step: 1 / c.fps, digits: 3, min: L.in + 1 / c.fps, max: c.duration, onBegin: A.begin, onEnd: () => A.commit('出点'), onInput: (v) => { L.out = v; A.changed('prop'); }});
    const stF = UI.num({ value: L.startTime, step: 1 / c.fps, digits: 3, onBegin: A.begin, onEnd: () => A.commit('起始时间'), onInput: (v) => { L.startTime = v; A.changed('prop'); }});
    info.append(el('span', { class: 'lbl dim', text: '入点' }), inF, el('span', { class: 'lbl dim', text: '出点', style: { flex: 'none' } }), outF, el('span', { class: 'lbl dim', text: '起始', style: { flex: 'none' } }), stF);
    body.appendChild(info);
    if (L.type !== 'camera' && L.type !== 'light') {
      const r = el('div', { class: 'row' });
      const par = UI.select({ options: [['', '（无父级）']].concat(c.layers.filter((q) => q !== L && !A.isAncestor(L, q.id)).map((q) => [q.id, q.name])), value: L.parent || '', onChange: (v) => A.setParent(L, v || null) });
      r.append(el('span', { class: 'lbl dim', text: '父级' }), par);
      if (L.type !== 'null' && L.type !== 'sound') {
        const mt = UI.select({ options: [['none', '无遮罩'], ['alpha', 'Alpha 遮罩'], ['alphaInv', 'Alpha 反转'], ['luma', '亮度遮罩'], ['lumaInv', '亮度反转']], value: L.matte.type, onChange: (v) => { A.edit('轨道遮罩', () => { L.matte.type = v; }); A.emit('project'); } });
        r.append(el('span', { class: 'lbl dim', text: '遮罩', style: { flex: 'none' } }), mt);
      }
      body.appendChild(r);
    }
    // 变换
    const tr = section('变换');
    for (const p of ['anchor', 'position', 'scale', 'rotation'].concat(L.is3D ? ['rotX', 'rotY'] : []).concat(['opacity'])) tr.appendChild(propRow(L, 'transform.' + p, { step: 1, digits: p === 'opacity' || p === 'scale' ? 1 : 2, min: p === 'opacity' ? 0 : p === 'scale' ? 0 : undefined, max: p === 'opacity' ? 100 : undefined }));
    body.appendChild(tr);
    const fn = { shape: shapeSection, text: textSection, geo: geoSection, camera: cameraSection, light: lightSection, particle: particleSection, sound: soundSection, precomp: precompSection, adjust: () => {}, null: () => {} }[L.type];
    if (fn) fn(L, body);
    maskSection(L, body);
    effectSection(L, body);
    // 错误提示
    const errBox = el('div');
    updaters.push(() => {
      const msgs = [];
      for (const [k, v] of M.errors) if (k.startsWith(L.id + ':')) msgs.push(PR.label(L, k.slice(L.id.length + 1)) + '：' + v);
      const ne = N.errors.get(L.id);
      if (ne) msgs.push('节点图：' + ne);
      errBox.textContent = '';
      for (const m of msgs) errBox.appendChild(el('div', { class: 'err-line', text: m }));
    });
    body.appendChild(errBox);
    refresh();
  }
  function section(title, actions) {
    const s = el('div', { class: 'sec-title' }, [el('span', { text: title })]);
    if (actions) { const pa = el('span', { class: 'pa' }); for (const a of actions) pa.appendChild(a); s.appendChild(pa); }
    const box = el('div');
    box.head = s;
    return box;
  }
  const mini = (text, title, fn) => el('button', { class: 'mini', text, title, onclick: (e) => { e.stopPropagation(); fn(); } });
  const addMenu = (title, items, e) => UI.menu(items, e.clientX, e.clientY);
  const layerOptions = (filter, cur) => A.comp().layers.filter((q) => !filter || q.type === filter).map((q) => [q.id, q.name]);

  /* ---------- 通用属性行 ---------- */
  function propRow(L, path, o) {
    o = o || {};
    const pr = M.getProp(L, path);
    if (!pr) return el('div');
    const row = el('div', { class: 'row' + (o.cls ? ' ' + o.cls : '') });
    const lbl = el('span', { class: 'lbl' + (o.dim ? ' dim' : ''), text: o.label || UI.label(path), title: path });
    const fields = el('span', { style: { display: 'inline-flex', gap: '3px', alignItems: 'center' } });
    const setters = [];
    const begin = () => A.begin(), end = () => A.commit('修改属性');
    const set = (v) => { A.setPropQuiet(L, path, v); A.changed('prop'); };
    const cur = () => M.evalProp(L, path, A.time);
    const numF = (get, put, step, digits, min, max) => {
      const f = UI.num({ value: get(), step: step || 1, digits: digits === undefined ? 2 : digits, min, max, onBegin: begin, onEnd: end, onInput: (x) => { const v = cur(); const nv = Array.isArray(v) ? v.slice() : v; const r = put(nv, x); set(r === undefined ? nv : r); } });
      setters.push(() => f.setValue(get()));
      return f;
    };
    if (pr.type === 'num' || pr.type === 'int') fields.appendChild(numF(() => cur(), (v, x) => x, o.step || (pr.type === 'int' ? 1 : 1), o.digits, o.min, o.max));
    else if (pr.type === 'vec2' || pr.type === 'vec3') { const n = pr.type === 'vec2' ? 2 : 3; for (let i = 0; i < n; i++) fields.appendChild(numF(() => { const v = cur(); return typeof v === 'number' ? v : v[i]; }, (nv, x) => { nv[i] = x; }, o.step, o.digits, o.min, o.max)); }
    else if (pr.type === 'color') { const f = UI.color({ value: cur(), onBegin: begin, onEnd: end, onInput: set }); setters.push(() => f.setValue(cur())); fields.appendChild(f); }
    else if (pr.type === 'bool') { const cb = el('input', { type: 'checkbox' }); cb.checked = !!cur(); cb.addEventListener('change', () => set(cb.checked)); setters.push(() => { cb.checked = !!cur(); }); fields.appendChild(cb); }
    else if (pr.type === 'str') { const t = el('input', { class: 'txt', value: cur(), spellcheck: 'false' }); t.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') t.blur(); }); t.addEventListener('change', () => set(t.value)); setters.push(() => { if (document.activeElement !== t) t.value = cur(); }); fields.appendChild(t); }
    else if (pr.type === 'path') { const b = el('button', { class: 'btn sm', text: '编辑路径' }); b.addEventListener('click', () => { A.pathEdit = o.editId || null; A.requestRender(); }); fields.appendChild(b); const info = el('span', { class: 'chip', text: '' }); setters.push(() => { const v = cur(); info.textContent = v && v.pts ? P.count(v) + ' 个节点' + (v.closed ? ' · 闭合' : ' · 开放') : ''; }); fields.appendChild(info); }
    const kb = el('button', { class: 'kbtn', title: '关键帧：单击在当前时刻添加/移除；右键关闭动画' });
    kb.appendChild(UI.icon('diamond', 11));
    kb.addEventListener('click', () => { if (!pr.keys) A.toggleAnim(L, path); else if (A.keyAt(L, path) >= 0) A.removeKey(L, path); else A.addKey(L, path); });
    kb.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); if (pr.keys) A.toggleAnim(L, path); });
    const fb = el('button', { class: 'kbtn fx', text: 'ƒx', title: '表达式开关' });
    fb.addEventListener('click', () => { A.setExpr(L, path, pr.expr || 'value', !pr.exprOn); rebuild(); });
    row.append(lbl, fields, kb, fb);
    updaters.push(() => {
      for (const s of setters) s();
      const at = A.keyAt(L, path);
      kb.classList.toggle('on', !!pr.keys);
      kb.style.color = at >= 0 ? '#ffd24a' : pr.keys ? '#ff9a3c' : '';
      fb.classList.toggle('on', !!pr.exprOn);
    });
    const box = el('div', null, [row]);
    if (pr.exprOn) box.appendChild(exprRow(L, path));
    return box;
  }
  function exprRow(L, path) {
    const pr = M.getProp(L, path);
    const ta = el('textarea', { class: 'expr', spellcheck: 'false', title: '表达式：Enter 确认，Esc 取消。time、value、wiggle、loopOut、linear、ease、thisLayer、thisComp、valueAtTime 等' });
    ta.value = pr.expr || '';
    const err = el('div', { class: 'err-line' });
    const commit = () => { if (ta.value !== pr.expr) A.setExpr(L, path, ta.value, true); };
    ta.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); commit(); ta.blur(); } else if (e.key === 'Escape') { ta.value = pr.expr; ta.blur(); } });
    ta.addEventListener('blur', commit);
    updaters.push(() => { const m = M.errors.get(L.id + ':' + path); err.textContent = m || ''; ta.classList.toggle('bad', !!m); });
    return el('div', { style: { padding: '2px 6px 4px' } }, [ta, err]);
  }
  PR.exprRow = exprRow;
  PR.propRow = propRow;

  /* ---------- 各图层类型 ---------- */
  function shapeSection(L, body) {
    const c = L.shape.contents;
    const add = mini('+ 添加', '添加内容项', (e) => addMenu('添加内容', [
      { head: '路径' },
      { label: '矩形', run: () => addItem(L, M.newShapeItem('path', { type: 'rect', size: [200, 200] })) },
      { label: '椭圆', run: () => addItem(L, M.newShapeItem('path', { type: 'ellipse', size: [200, 200] })) },
      { label: '贝塞尔路径', run: () => addItem(L, M.newShapeItem('path', { type: 'bezier', path: P.rect(0, 0, 200, 200, 0) })) },
      { label: '文字轮廓…', run: () => { const ts = A.comp().layers.filter((q) => q.type === 'text'); if (!ts.length) { UI.toast('合成里还没有文字图层'); return; } addItem(L, M.newShapeItem('path', { type: 'textOutline', layerId: ts[0].id, text: ts[0].text.value })); } },
      { sep: 1 }, { head: '绘制与处理' },
      { label: '填充', run: () => addItem(L, M.newShapeItem('fill', { color: [0.9, 0.5, 0.2, 1] })) },
      { label: '描边', run: () => addItem(L, M.newShapeItem('stroke', { color: [1, 1, 1, 1], width: 4 })) },
      { label: '修剪路径', run: () => addItem(L, M.newShapeItem('trim')) },
      { label: '重复器', run: () => addItem(L, M.newShapeItem('repeater')) },
      { label: '布尔运算', run: () => addItem(L, M.newShapeItem('boolean')) },
      { label: '变换', run: () => addItem(L, M.newShapeItem('transform')) },
    ], e));
    const s = section('内容', [add]);
    s.appendChild(el('div', { class: 'note', style: { padding: '0 8px 4px' }, text: '自上而下：路径累积成段，填充/描边成段出图；布尔/修剪/重复器作用于当前段。' }));
    c.forEach((it, i) => {
      const base = 'shape.contents.' + i + '.';
      const r = el('div', { class: 'row' + (A.pathEdit === it.id ? ' sel' : '') });
      const tw = el('span', { class: 'tw', text: it.open ? '▾' : '▸', onclick: () => { it.open = !it.open; rebuild(); } });
      const nm = el('span', { class: 'lbl', text: it.name + '（' + ({ path: '路径', fill: '填充', stroke: '描边', trim: '修剪', repeater: '重复器', boolean: '布尔', transform: '变换' })[it.kind] + '）' });
      r.append(tw, nm, mini('↑', '上移', () => moveItem(L, i, -1)), mini('↓', '下移', () => moveItem(L, i, 1)), mini('✕', '删除', () => { A.edit('删除内容项', () => { L.shape.contents.splice(i, 1); }); A.emit('project'); }));
      s.appendChild(r);
      if (!it.open) return;
      if (it.kind === 'path') {
        if (it.type === 'rect' || it.type === 'ellipse') { s.appendChild(propRow(L, base + 'center', { cls: 'sub' })); s.appendChild(propRow(L, base + 'size', { cls: 'sub' })); if (it.type === 'rect') s.appendChild(propRow(L, base + 'round', { cls: 'sub', min: 0 })); }
        else if (it.type === 'bezier') s.appendChild(propRow(L, base + 'path', { cls: 'sub', label: '路径', editId: it.id }));
        else {
          const r2 = el('div', { class: 'row sub' });
          const ts = A.comp().layers.filter((q) => q.type === 'text');
          r2.append(el('span', { class: 'lbl dim', text: '文字图层' }), UI.select({ options: [['', '（内置文字）']].concat(ts.map((q) => [q.id, q.name])), value: it.layerId || '', onChange: (v) => { A.edit('文字轮廓来源', () => { it.layerId = v || null; }); A.emit('project'); } }));
          s.appendChild(r2);
          if (!it.layerId) s.appendChild(propRow(L, base + 'fontSize', { cls: 'sub', min: 1 }));
        }
        const r3 = el('div', { class: 'row sub' });
        r3.append(el('span', { class: 'lbl dim', text: '类型' }), UI.select({ options: [['rect', '矩形'], ['ellipse', '椭圆'], ['bezier', '贝塞尔'], ['textOutline', '文字轮廓']], value: it.type, onChange: (v) => { A.edit('更改路径类型', () => { const n = M.newShapeItem('path', { type: v }); n.id = it.id; n.name = it.name; n.open = true; L.shape.contents[i] = n; }); A.emit('project'); } }));
        s.appendChild(r3);
      } else if (it.kind === 'fill') { s.appendChild(propRow(L, base + 'color', { cls: 'sub' })); s.appendChild(propRow(L, base + 'opacity', { cls: 'sub', min: 0, max: 100 })); const r2 = el('div', { class: 'row sub' }); r2.append(el('span', { class: 'lbl dim', text: '填充规则' }), UI.select({ options: [['nonzero', '非零环绕'], ['evenodd', '奇偶']], value: it.rule || 'nonzero', onChange: (v) => { A.edit('填充规则', () => { it.rule = v; }); A.changed('prop'); }})); s.appendChild(r2); }
      else if (it.kind === 'stroke') { s.appendChild(propRow(L, base + 'color', { cls: 'sub' })); s.appendChild(propRow(L, base + 'opacity', { cls: 'sub', min: 0, max: 100 })); s.appendChild(propRow(L, base + 'width', { cls: 'sub', min: 0 })); const r2 = el('div', { class: 'row sub' }); r2.append(el('span', { class: 'lbl dim', text: '线帽 / 连接' }), UI.select({ options: [['round', '圆头'], ['butt', '平头'], ['square', '方头']], value: it.cap, onChange: (v) => { A.edit('线帽', () => { it.cap = v; }); A.changed('prop'); }}), UI.select({ options: [['round', '圆角'], ['miter', '尖角']], value: it.join, onChange: (v) => { A.edit('连接', () => { it.join = v; }); A.changed('prop'); }})); s.appendChild(r2); }
      else if (it.kind === 'trim') for (const k of ['start', 'end', 'offset', 'stagger']) s.appendChild(propRow(L, base + k, { cls: 'sub' }));
      else if (it.kind === 'repeater') for (const k of ['copies', 'anchor', 'position', 'scale', 'rotation']) s.appendChild(propRow(L, base + k, { cls: 'sub' }));
      else if (it.kind === 'boolean') { const r2 = el('div', { class: 'row sub' }); r2.append(el('span', { class: 'lbl dim', text: '运算' }), UI.select({ options: [['union', '并集'], ['difference', '差集'], ['intersect', '交集'], ['xor', '异或']], value: it.op, onChange: (v) => { A.edit('布尔运算', () => { it.op = v; }); A.changed('prop'); }})); s.appendChild(r2); }
      else if (it.kind === 'transform') for (const k of ['anchor', 'position', 'scale', 'rotation']) s.appendChild(propRow(L, base + k, { cls: 'sub' }));
    });
    body.appendChild(s);
  }
  function addItem(L, it) { A.edit('添加内容项', () => { it.open = true; const c = L.shape.contents; const fi = c.findIndex((q) => q.kind === 'fill' || q.kind === 'stroke'); if (it.kind === 'path' || fi < 0) c.push(it); else c.splice(fi, 0, it); }); A.emit('project'); }
  function moveItem(L, i, d) { const c = L.shape.contents, j = i + d; if (j < 0 || j >= c.length) return; A.edit('调整内容顺序', () => { const it = c.splice(i, 1)[0]; c.splice(j, 0, it); }); A.emit('project'); }

  function textSection(L, body) {
    const s = section('文字');
    const ta = el('textarea', { class: 'expr', style: { minHeight: '40px', color: '#e8ebf0', borderColor: 'var(--line)', margin: '2px 6px', width: 'calc(100% - 12px)' }, spellcheck: 'false', data: { text: '1' } });
    ta.value = L.text.value;
    ta.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) ta.blur(); });
    ta.addEventListener('change', () => { A.edit('修改文字', () => { L.text.value = ta.value; }); A.emit('project'); });
    s.appendChild(ta);
    const F = AE.Font, meta = F.meta || {};
    s.appendChild(el('div', { class: 'note', style: { padding: '0 8px 4px' }, text: '字体：' + (meta.name || '内置字体') + '。' + (meta.range || '') }));
    s.appendChild(propRow(L, 'text.fontSize', { min: 1 }));
    s.appendChild(propRow(L, 'text.leading', { step: 0.05 }));
    s.appendChild(propRow(L, 'text.tracking', { step: 1 }));
    const r = el('div', { class: 'row' });
    r.append(el('span', { class: 'lbl dim', text: '对齐' }), UI.select({ options: [['left', '左'], ['center', '居中'], ['right', '右']], value: L.text.align, onChange: (v) => { A.edit('对齐', () => { L.text.align = v; }); A.changed('prop'); }}), UI.select({ options: [['top', '顶'], ['middle', '中'], ['bottom', '底']], value: L.text.valign, onChange: (v) => { A.edit('垂直对齐', () => { L.text.valign = v; }); A.changed('prop'); }}));
    s.appendChild(r);
    s.appendChild(propRow(L, 'text.fill'));
    s.appendChild(propRow(L, 'text.fillOpacity', { min: 0, max: 100 }));
    const sr = el('div', { class: 'row' });
    sr.append(el('span', { class: 'lbl dim', text: '描边' }), UI.check('', L.text.stroke.enabled, (v) => { A.edit('文字描边', () => { L.text.stroke.enabled = v; }); rebuild(); }));
    s.appendChild(sr);
    if (L.text.stroke.enabled) { s.appendChild(propRow(L, 'text.stroke.color')); s.appendChild(propRow(L, 'text.stroke.width', { min: 0 })); s.appendChild(propRow(L, 'text.stroke.opacity', { min: 0, max: 100 })); }
    const an = section('动画器', [mini('+ 动画器', '添加文字动画器', () => { A.edit('添加动画器', () => { const a = M.newAnimator(); a.open = true; L.text.animators.push(a); }); A.emit('project'); })]);
    L.text.animators.forEach((a, i) => {
      const base = 'text.animators.' + i + '.';
      const r2 = el('div', { class: 'row' });
      r2.append(el('span', { class: 'tw', text: a.open ? '▾' : '▸', onclick: () => { a.open = !a.open; rebuild(); } }), el('span', { class: 'lbl', text: a.name }), mini('✕', '删除', () => { A.edit('删除动画器', () => { L.text.animators.splice(i, 1); }); A.emit('project'); }));
      an.appendChild(r2);
      if (!a.open) return;
      const r3 = el('div', { class: 'row sub' });
      r3.append(el('span', { class: 'lbl dim', text: '选择范围' }), UI.select({ options: [['char', '按字'], ['word', '按词'], ['line', '按行']], value: a.unit, onChange: (v) => { A.edit('动画器范围', () => { a.unit = v; }); A.changed('prop'); }}), UI.select({ options: [['square', '方形'], ['ramp', '渐升'], ['rampDown', '渐降'], ['triangle', '三角']], value: a.shape, onChange: (v) => { A.edit('动画器形状', () => { a.shape = v; }); A.changed('prop'); }}), UI.select({ options: [['linear', '线性'], ['easeIn', '缓入'], ['easeOut', '缓出'], ['easeInOut', '缓入缓出']], value: a.ease, onChange: (v) => { A.edit('动画器缓动', () => { a.ease = v; }); A.changed('prop'); }}));
      an.appendChild(r3);
      for (const k of ['start', 'end', 'offset', 'softness', 'position', 'rotation', 'scale', 'opacity']) an.appendChild(propRow(L, base + k, { cls: 'sub' }));
    });
    s.appendChild(an);
    body.appendChild(s);
  }

  function geoSection(L, body) {
    const g = L.geo, src = g.source;
    const s = section('几何');
    const r = el('div', { class: 'row' });
    r.append(el('span', { class: 'lbl dim', text: '源' }), UI.select({ options: [['path', '路径'], ['text', '文字图层'], ['shape', '形状图层'], ['primitive', '基础体'], ['nodes', '节点图']], value: src.type, onChange: (v) => { A.edit('几何源', () => { if (v === 'path') g.source = { type: 'path', path: M.P(P.rect(0, 0, 300, 300, 30), 'path') }; else if (v === 'primitive') g.source = { type: 'primitive', kind: 'box', size: M.P([300, 300, 300], 'vec3'), radius: M.P(150, 'num'), radius2: M.P(40, 'num') }; else if (v === 'nodes') { if (!L.nodes) { L.nodes = N.newGraph(); const o = N.newNode(L.nodes, 'output', 0, 0); if (src.type === 'path') { const a = N.newNode(L.nodes, 'pathIn', 0, -200); a.params.shape.v = 'layer'; const sh = A.comp().layers.find((q) => q.type === 'shape'); if (sh) a.params.layerId.v = sh.id; N.connect(L.nodes, a, 'geo', o, 'geo'); } else if (src.type === 'primitive') { const a = N.newNode(L.nodes, src.kind === 'box' ? 'cube' : src.kind, 0, -200); if (src.kind === 'box') a.params.size.v = M.evalProp(L, 'geo.source.size', A.time); N.connect(L.nodes, a, 'geo', o, 'geo'); } } g.source = { type: 'nodes' }; } else g.source = { type: v, layerId: null }; }); A.emit('project'); } }));
    s.appendChild(r);
    if (src.type === 'path') s.appendChild(propRow(L, 'geo.source.path', { label: '轮廓', editId: 'geo:' + L.id }));
    else if (src.type === 'text' || src.type === 'shape') { const r2 = el('div', { class: 'row' }); r2.append(el('span', { class: 'lbl dim', text: src.type === 'text' ? '文字图层' : '形状图层' }), UI.select({ options: [['', '（选择）']].concat(layerOptions(src.type)), value: src.layerId || '', onChange: (v) => { A.edit('几何来源图层', () => { src.layerId = v || null; }); A.changed('prop'); }})); s.appendChild(r2); }
    else if (src.type === 'primitive') {
      const r2 = el('div', { class: 'row' });
      r2.append(el('span', { class: 'lbl dim', text: '基础体' }), UI.select({ options: [['box', '立方体'], ['sphere', '球体'], ['cylinder', '圆柱'], ['plane', '平面'], ['torus', '圆环']], value: src.kind, onChange: (v) => { A.edit('基础体', () => { src.kind = v; }); A.emit('project'); } }));
      s.appendChild(r2);
      if (src.kind === 'box' || src.kind === 'plane') s.appendChild(propRow(L, 'geo.source.size', { label: '尺寸' }));
      else if (src.kind === 'cylinder') { s.appendChild(propRow(L, 'geo.source.radius', { label: '半径' })); s.appendChild(propRow(L, 'geo.source.radius2', { label: '顶半径' })); s.appendChild(propRow(L, 'geo.source.size', { label: '高度' })); }
      else { s.appendChild(propRow(L, 'geo.source.radius', { label: '半径' })); if (src.kind === 'torus') s.appendChild(propRow(L, 'geo.source.radius2', { label: '管半径' })); }
    } else {
      const info = el('div', { class: 'note', style: { padding: '2px 8px' } });
      updaters.push(() => { info.textContent = '节点图：' + N.describe(N.evalLayer(L, A.time)) + '（在左下「节点」面板编辑）'; });
      s.appendChild(info);
    }
    if (src.type !== 'nodes') { s.appendChild(propRow(L, 'geo.extrude.depth', { min: 0 })); s.appendChild(propRow(L, 'geo.extrude.bevel', { min: 0 })); const r3 = el('div', { class: 'row' }); r3.append(el('span', { class: 'lbl dim', text: '倒角分段 / 深度分段' }), UI.num({ value: g.extrude.bevelSegs, step: 1, digits: 0, min: 1, max: 8, onBegin: A.begin, onEnd: () => A.commit('分段'), onInput: (v) => { g.extrude.bevelSegs = v; A.changed('prop'); }}), UI.num({ value: g.extrude.depthSegs, step: 1, digits: 0, min: 1, max: 24, onBegin: A.begin, onEnd: () => A.commit('分段'), onInput: (v) => { g.extrude.depthSegs = v; A.changed('prop'); }})); s.appendChild(r3); }
    s.appendChild(propRow(L, 'geo.subdivide', { label: '细分边长', min: 0 }));
    const r4 = el('div', { class: 'row' });
    r4.append(el('span', { class: 'lbl dim', text: '阴影 / 碰撞' }), UI.check('投射', g.castShadow, (v) => { A.edit('投射阴影', () => { g.castShadow = v; }); A.changed('prop'); }), UI.check('接收', g.receiveShadow, (v) => { A.edit('接收阴影', () => { g.receiveShadow = v; }); A.changed('prop'); }), UI.check('碰撞体', g.collider, (v) => { A.edit('碰撞体', () => { g.collider = v; }); A.changed('prop'); }));
    s.appendChild(r4);
    body.appendChild(s);
    const m = section('材质');
    for (const k of ['color', 'metallic', 'roughness', 'emissive', 'emissiveIntensity', 'opacity', 'detail']) m.appendChild(propRow(L, 'geo.material.' + k, { min: k === 'metallic' || k === 'opacity' ? 0 : undefined, max: k === 'metallic' || k === 'opacity' ? 100 : undefined, step: k === 'roughness' || k === 'detail' ? 0.01 : 1, digits: k === 'roughness' || k === 'detail' ? 2 : 1 }));
    body.appendChild(m);
    // 图钉
    const pins = section('图钉', [mini('+ 图钉', '在画布上点击几何表面放置图钉（也可切换图钉工具）', () => { A.tool = 'pin'; A.emit('tool'); UI.toast('图钉工具：点击几何表面放置图钉'); })]);
    if (!g.deform.pins.length) pins.appendChild(el('div', { class: 'note', style: { padding: '0 8px' }, text: '用图钉工具点击几何表面添加；图钉可做位置/旋转/缩放动画。' }));
    g.deform.pins.forEach((pin, i) => {
      const base = 'geo.deform.pins.' + i + '.';
      const r5 = el('div', { class: 'row' });
      r5.append(el('span', { class: 'tw', text: pin.open ? '▾' : '▸', onclick: () => { pin.open = !pin.open; rebuild(); } }), el('span', { class: 'lbl', text: pin.name }), mini('✕', '删除图钉', () => { A.edit('删除图钉', () => { g.deform.pins.splice(i, 1); }); A.emit('project'); }));
      pins.appendChild(r5);
      if (pin.open) for (const k of ['position', 'rotation', 'scale', 'radius']) pins.appendChild(propRow(L, base + k, { cls: 'sub' }));
    });
    body.appendChild(pins);
    // 变形栈
    const ds = section('变形', [mini('+ 变形', '添加弯曲 / 扭转 / 场变形 / 噪波位移', (e) => addMenu('添加变形', [{ label: '弯曲', run: () => addDeform(L, 'bend') }, { label: '扭转', run: () => addDeform(L, 'twist') }, { label: '场变形', run: () => addDeform(L, 'field') }, { label: '噪波位移', run: () => addDeform(L, 'noise') }], e))]);
    g.deform.stack.forEach((d, i) => {
      const base = 'geo.deform.stack.' + i + '.';
      const r6 = el('div', { class: 'row' });
      r6.append(el('span', { class: 'tw', text: d.open ? '▾' : '▸', onclick: () => { d.open = !d.open; rebuild(); } }), UI.check('', d.enabled, (v) => { A.edit('变形开关', () => { d.enabled = v; }); A.changed('prop'); }), el('span', { class: 'lbl', text: d.name }), mini('✕', '删除', () => { A.edit('删除变形', () => { g.deform.stack.splice(i, 1); }); A.emit('project'); }));
      ds.appendChild(r6);
      if (!d.open) return;
      if (d.type === 'bend' || d.type === 'twist') { ds.appendChild(propRow(L, base + 'angle', { cls: 'sub' })); const r7 = el('div', { class: 'row sub' }); r7.append(el('span', { class: 'lbl dim', text: '轴' }), UI.select({ options: d.type === 'bend' ? [['x', 'X'], ['y', 'Y']] : [['x', 'X'], ['y', 'Y'], ['z', 'Z']], value: d.axis, onChange: (v) => { A.edit('变形轴', () => { d.axis = v; }); A.changed('prop'); }})); ds.appendChild(r7); }
      else if (d.type === 'field') { const r7 = el('div', { class: 'row sub' }); r7.append(el('span', { class: 'lbl dim', text: '空间场' }), UI.select({ options: [['', '（选择）']].concat((M.project().fields || []).map((f) => [f.id, f.name])), value: d.fieldId || '', onChange: (v) => { A.edit('变形场', () => { d.fieldId = v || null; }); A.changed('prop'); }})); ds.appendChild(r7); ds.appendChild(propRow(L, base + 'strength', { cls: 'sub' })); }
      else { for (const k of ['scale', 'strength', 'speed']) ds.appendChild(propRow(L, base + k, { cls: 'sub', step: k === 'scale' ? 0.001 : 0.1, digits: 3 })); const r7 = el('div', { class: 'row sub' }); r7.append(el('span', { class: 'lbl dim', text: '种子' }), UI.num({ value: d.seed, step: 1, digits: 0, onBegin: A.begin, onEnd: () => A.commit('种子'), onInput: (v) => { d.seed = v; A.changed('prop'); }})); ds.appendChild(r7); }
    });
    body.appendChild(ds);
  }
  function addDeform(L, type) { A.edit('添加变形', () => { const d = M.newDeform(type); d.open = true; if (type === 'field') { const f = (M.project().fields || [])[0]; d.fieldId = f ? f.id : null; } L.geo.deform.stack.push(d); }); A.emit('project'); }

  function cameraSection(L, body) {
    const s = section('摄像机');
    for (const k of ['fov', 'focus', 'aperture', 'poi']) s.appendChild(propRow(L, 'camera.' + k, { min: k === 'aperture' ? 0 : undefined, step: k === 'aperture' ? 0.5 : 1 }));
    body.appendChild(s);
  }
  function lightSection(L, body) {
    const s = section('灯光');
    const r = el('div', { class: 'row' });
    r.append(el('span', { class: 'lbl dim', text: '类型' }), UI.select({ options: [['directional', '平行光'], ['point', '点光源']], value: L.light.kind, onChange: (v) => { A.edit('灯光类型', () => { L.light.kind = v; }); A.emit('project'); } }), UI.check('投影', L.light.castShadow, (v) => { A.edit('投影', () => { L.light.castShadow = v; }); A.changed('prop'); }));
    s.appendChild(r);
    for (const k of ['color', 'intensity', 'falloff', 'poi']) if (k !== 'falloff' || L.light.kind === 'point') s.appendChild(propRow(L, 'light.' + k, { min: k === 'intensity' || k === 'falloff' ? 0 : undefined }));
    body.appendChild(s);
  }
  function precompSection(L, body) {
    const s = section('预合成');
    const r = el('div', { class: 'row' });
    r.append(el('span', { class: 'lbl dim', text: '合成' }), UI.select({ options: M.project().comps.map((c) => [c.id, c.name]), value: L.precomp.compId, onChange: (v) => { A.edit('预合成来源', () => { L.precomp.compId = v; }); A.emit('project'); } }));
    s.appendChild(r);
    const r2 = el('div', { class: 'row' });
    r2.append(el('span', { class: 'lbl dim', text: '时间重映射' }), UI.check('', L.timeRemapOn, (v) => { A.edit('时间重映射', () => { L.timeRemapOn = v; if (v && !L.precomp.timeRemap.keys) L.precomp.timeRemap.v = A.time - L.startTime; }); rebuild(); }));
    s.appendChild(r2);
    if (L.timeRemapOn) s.appendChild(propRow(L, 'precomp.timeRemap', { label: '合成内时间', step: 0.1 }));
    s.appendChild(el('div', { class: 'note', style: { padding: '0 8px' }, text: '未开启重映射时，预合成内时间 = 当前时间 − 起始时间；开启后可做变速、倒放与定格。' }));
    body.appendChild(s);
  }

  function particleSection(L, body) {
    const pl = L.particle;
    const em = section('发射器', [mini('+ 发射器', '添加发射器', () => { A.edit('添加发射器', () => { const e = M.newEmitter({ rate: 100 }); e.open = true; pl.emitters.push(e); }); A.emit('project'); })]);
    pl.emitters.forEach((e, i) => {
      const base = 'particle.emitters.' + i + '.';
      const r = el('div', { class: 'row' });
      r.append(el('span', { class: 'tw', text: e.open ? '▾' : '▸', onclick: () => { e.open = !e.open; rebuild(); } }), UI.check('', e.enabled, (v) => { A.edit('发射器开关', () => { e.enabled = v; }); A.changed('prop'); }), el('span', { class: 'lbl', text: e.name }), mini('✕', '删除', () => { A.edit('删除发射器', () => { pl.emitters.splice(i, 1); }); A.emit('project'); }));
      em.appendChild(r);
      if (!e.open) return;
      const r2 = el('div', { class: 'row sub' });
      r2.append(el('span', { class: 'lbl dim', text: '发射源' }), UI.select({ options: [['point', '点'], ['curve', '曲线（形状图层）'], ['surface', '几何表面']], value: e.source.type, onChange: (v) => { A.edit('发射源', () => { e.source.type = v; }); rebuild(); } }));
      if (e.source.type !== 'point') r2.append(UI.select({ options: [['', '（选择图层）']].concat(layerOptions(e.source.type === 'curve' ? 'shape' : 'geo')), value: e.source.layerId || '', onChange: (v) => { A.edit('发射源图层', () => { e.source.layerId = v || null; }); A.changed('prop'); }}));
      em.appendChild(r2);
      if (e.source.type === 'point') em.appendChild(propRow(L, base + 'position', { cls: 'sub' }));
      // 爆发
      const br = el('div', { class: 'row sub' });
      br.append(el('span', { class: 'lbl dim', text: '爆发' }), mini('+ 爆发', '在播放头处添加一次爆发', () => { A.edit('添加爆发', () => { e.bursts.push({ t: A.snapT(A.time), count: 200 }); e.bursts.sort((a, b) => a.t - b.t); }); rebuild(); }));
      em.appendChild(br);
      e.bursts.forEach((b, bi) => {
        const rb = el('div', { class: 'row sub2' });
        rb.append(UI.num({ value: b.t, step: 1 / A.comp().fps, digits: 3, min: 0, onBegin: A.begin, onEnd: () => A.commit('爆发时间'), onInput: (v) => { b.t = v; A.changed('prop'); }}), el('span', { class: 'lbl dim', text: '秒 ×', style: { flex: 'none' } }), UI.num({ value: b.count, step: 10, digits: 0, min: 0, onBegin: A.begin, onEnd: () => A.commit('爆发数量'), onInput: (v) => { b.count = v; A.changed('prop'); }}), mini('✕', '删除', () => { A.edit('删除爆发', () => { e.bursts.splice(bi, 1); }); rebuild(); }));
        em.appendChild(rb);
      });
      for (const k of ['rate', 'lifetime', 'lifeRandom', 'speed', 'speedRandom', 'spread', 'direction', 'inherit', 'drag', 'gravity', 'size', 'color', 'color2']) em.appendChild(propRow(L, base + k, { cls: 'sub' }));
      const r3 = el('div', { class: 'row sub' });
      r3.append(el('span', { class: 'lbl dim', text: '碰撞' }), UI.check('启用', e.collide, (v) => { A.edit('碰撞', () => { e.collide = v; }); rebuild(); }), UI.check('沿法线发射', e.useNormal, (v) => { A.edit('法线', () => { e.useNormal = v; }); A.changed('prop'); }));
      em.appendChild(r3);
      if (e.collide) {
        for (const k of ['bounce', 'friction']) em.appendChild(propRow(L, base + k, { cls: 'sub' }));
        const r4 = el('div', { class: 'row sub' });
        r4.append(el('span', { class: 'lbl dim', text: '命中事件' }), UI.check('变色', e.onHit.color, (v) => { A.edit('命中变色', () => { e.onHit.color = v; }); A.changed('prop'); }), el('span', { class: 'lbl dim', text: '次级', style: { flex: 'none' } }), UI.num({ value: e.onHit.secondary, step: 1, digits: 0, min: 0, max: 8, onBegin: A.begin, onEnd: () => A.commit('次级发射'), onInput: (v) => { e.onHit.secondary = v; A.changed('prop'); }}));
        em.appendChild(r4);
        for (const k of ['life', 'secSpeed', 'secLife']) em.appendChild(propRow(L, base + 'onHit.' + k, { cls: 'sub2' }));
      }
    });
    body.appendChild(em);
    const fs = section('力场', [mini('+ 力场', '添加力场', (e) => addMenu('添加力场', [{ label: '重力', run: () => addForce(L, 'gravity') }, { label: '方向力', run: () => addForce(L, 'directional') }, { label: '吸引', run: () => addForce(L, 'attract') }, { label: '排斥', run: () => addForce(L, 'repel') }, { label: '空间场', run: () => addForce(L, 'field') }], e))]);
    pl.forces.forEach((f, i) => {
      const base = 'particle.forces.' + i + '.';
      const r = el('div', { class: 'row' });
      r.append(el('span', { class: 'tw', text: f.open ? '▾' : '▸', onclick: () => { f.open = !f.open; rebuild(); } }), UI.check('', f.enabled, (v) => { A.edit('力场开关', () => { f.enabled = v; }); A.changed('prop'); }), el('span', { class: 'lbl', text: f.name }), mini('✕', '删除', () => { A.edit('删除力场', () => { pl.forces.splice(i, 1); }); A.emit('project'); }));
      fs.appendChild(r);
      if (!f.open) return;
      fs.appendChild(propRow(L, base + 'strength', { cls: 'sub' }));
      if (f.type === 'directional') fs.appendChild(propRow(L, base + 'direction', { cls: 'sub' }));
      if (f.type === 'attract' || f.type === 'repel') { fs.appendChild(propRow(L, base + 'position', { cls: 'sub' })); fs.appendChild(propRow(L, base + 'radius', { cls: 'sub' })); }
      if (f.type === 'field') { const r2 = el('div', { class: 'row sub' }); r2.append(el('span', { class: 'lbl dim', text: '空间场' }), UI.select({ options: [['', '（选择）']].concat((M.project().fields || []).map((x) => [x.id, x.name])), value: f.fieldId || '', onChange: (v) => { A.edit('力场来源', () => { f.fieldId = v || null; }); A.changed('prop'); }})); fs.appendChild(r2); }
    });
    body.appendChild(fs);
    const rs = section('渲染');
    const r = el('div', { class: 'row' });
    r.append(el('span', { class: 'lbl dim', text: '外观' }), UI.select({ options: [['spark', '火花'], ['dot', '圆点']], value: pl.render.type, onChange: (v) => { A.edit('粒子外观', () => { pl.render.type = v; }); A.changed('prop'); }}), UI.check('相加混合', pl.render.additive, (v) => { A.edit('混合', () => { pl.render.additive = v; }); A.changed('prop'); }));
    rs.appendChild(r);
    rs.appendChild(propRow(L, 'particle.render.stretch', { label: '速度拉伸', step: 0.1 }));
    rs.appendChild(propRow(L, 'particle.render.gain', { label: '亮度', step: 0.1 }));
    const r2 = el('div', { class: 'row' });
    r2.append(el('span', { class: 'lbl dim', text: '拖尾' }), UI.check('', pl.render.trail.enabled, (v) => { A.edit('拖尾', () => { pl.render.trail.enabled = v; }); rebuild(); }));
    rs.appendChild(r2);
    if (pl.render.trail.enabled) for (const k of ['length', 'width', 'fade']) rs.appendChild(propRow(L, 'particle.render.trail.' + k, { cls: 'sub', step: k === 'length' ? 0.01 : 0.1 }));
    const r3 = el('div', { class: 'row' });
    r3.append(el('span', { class: 'lbl dim', text: '最大粒子数' }), UI.num({ value: pl.maxParticles, step: 500, digits: 0, min: 100, max: 50000, onBegin: A.begin, onEnd: () => A.commit('最大粒子数'), onInput: (v) => { pl.maxParticles = v; A.changed('prop'); }}));
    rs.appendChild(r3);
    body.appendChild(rs);
  }
  function addForce(L, type) { A.edit('添加力场', () => { const f = M.newForce(type); f.open = true; if (type === 'field') { const x = (M.project().fields || [])[0]; f.fieldId = x ? x.id : null; } L.particle.forces.push(f); }); A.emit('project'); }

  function soundSection(L, body) {
    const s = section('音色');
    s.appendChild(propRow(L, 'sound.master', { label: '主音量', min: 0, max: 100 }));
    const waves = Object.keys(AE.Sound.WAVES).map((k) => [k, AE.Sound.WAVES[k]]);
    L.sound.voices.forEach((v, i) => {
      const base = 'sound.voices.' + i + '.';
      const r = el('div', { class: 'row' });
      r.append(el('span', { class: 'tw', text: v.open ? '▾' : '▸', onclick: () => { v.open = !v.open; rebuild(); } }), el('span', { class: 'lbl', text: v.name }), mini('✕', '删除音色', () => { if (L.sound.voices.length < 2) return; A.edit('删除音色', () => { L.sound.voices.splice(i, 1); }); A.emit('project'); }));
      s.appendChild(r);
      if (!v.open) return;
      const r2 = el('div', { class: 'row sub' });
      r2.append(el('span', { class: 'lbl dim', text: '波形' }), UI.select({ options: waves, value: v.wave, onChange: (x) => { A.edit('波形', () => { v.wave = x; }); A.changed('prop'); }}));
      s.appendChild(r2);
      for (const k of ['gain', 'pan', 'pitch', 'attack', 'decay', 'sustain', 'release', 'cutoff', 'fm', 'fmRatio', 'noise']) s.appendChild(propRow(L, base + k, { cls: 'sub', step: k === 'attack' || k === 'decay' || k === 'release' ? 0.01 : k === 'fmRatio' ? 0.01 : 1 }));
      const er = el('div', { class: 'row sub' });
      er.append(el('span', { class: 'lbl dim', text: '音符事件' }), mini('+ 音符', '在播放头处添加音符', () => { A.edit('添加音符', () => { v.events.push({ t: A.snapT(A.time), dur: 0.3, note: 0, vel: 0.8 }); v.events.sort((a, b) => a.t - b.t); }); rebuild(); }));
      s.appendChild(er);
      v.events.forEach((ev, ei) => {
        const re = el('div', { class: 'row sub2' });
        const nf = (val, step, digits, put, title) => UI.num({ value: val, step, digits, title, onBegin: A.begin, onEnd: () => A.commit('音符'), onInput: (x) => { put(x); A.changed('prop'); }});
        re.append(nf(ev.t, 1 / A.comp().fps, 3, (x) => { ev.t = Math.max(0, x); }, '起始时间（秒）'), nf(ev.dur, 0.05, 2, (x) => { ev.dur = Math.max(0.02, x); }, '时值（秒）'), nf(ev.note, 1, 1, (x) => { ev.note = x; }, '音高（半音，0 = A3）'), nf(ev.vel === undefined ? 0.8 : ev.vel, 0.05, 2, (x) => { ev.vel = U.clamp(x, 0, 1); }, '力度'), mini('✕', '删除', () => { A.edit('删除音符', () => { v.events.splice(ei, 1); }); rebuild(); }));
        s.appendChild(re);
      });
    });
    s.appendChild(el('div', { class: 'row' }, [mini('+ 音色', '添加一个音色', () => { A.edit('添加音色', () => { const v = M.newVoice({ name: '音色 ' + (L.sound.voices.length + 1), wave: 'sine', gain: 40 }); v.open = true; L.sound.voices.push(v); }); A.emit('project'); })]));
    body.appendChild(s);
  }

  function maskSection(L, body) {
    if (L.type === 'camera' || L.type === 'light' || L.type === 'sound') return;
    const s = section('蒙版', [mini('+ 蒙版', '添加蒙版', (e) => addMenu('添加蒙版', [{ label: '矩形蒙版', run: () => addMask(L, 'rect') }, { label: '椭圆蒙版', run: () => addMask(L, 'ellipse') }, { label: '路径蒙版', run: () => addMask(L, 'path') }], e))]);
    L.masks.forEach((mk, i) => {
      const base = 'masks.' + i + '.';
      const r = el('div', { class: 'row' });
      r.append(el('span', { class: 'tw', text: mk.open ? '▾' : '▸', onclick: () => { mk.open = !mk.open; rebuild(); } }), UI.check('', mk.visible, (v) => { A.edit('蒙版开关', () => { mk.visible = v; }); A.changed('prop'); }), el('span', { class: 'lbl', text: mk.name }), mini('✕', '删除蒙版', () => { A.edit('删除蒙版', () => { L.masks.splice(i, 1); }); A.emit('project'); }));
      s.appendChild(r);
      if (!mk.open) return;
      const r2 = el('div', { class: 'row sub' });
      r2.append(el('span', { class: 'lbl dim', text: '形状 / 模式' }), UI.select({ options: [['rect', '矩形'], ['ellipse', '椭圆'], ['path', '路径']], value: mk.shape, onChange: (v) => { A.edit('蒙版形状', () => { mk.shape = v; }); rebuild(); } }), UI.select({ options: [['add', '相加'], ['subtract', '相减'], ['intersect', '相交'], ['difference', '差值']], value: mk.mode, onChange: (v) => { A.edit('蒙版模式', () => { mk.mode = v; }); A.changed('prop'); }}), UI.check('反转', mk.inverted, (v) => { A.edit('蒙版反转', () => { mk.inverted = v; }); A.changed('prop'); }));
      s.appendChild(r2);
      if (mk.shape === 'path') s.appendChild(propRow(L, base + 'path', { cls: 'sub', label: '路径', editId: 'mask:' + i }));
      else { s.appendChild(propRow(L, base + 'center', { cls: 'sub' })); s.appendChild(propRow(L, base + 'size', { cls: 'sub' })); if (mk.shape === 'rect') s.appendChild(propRow(L, base + 'round', { cls: 'sub', min: 0 })); }
      s.appendChild(propRow(L, base + 'feather', { cls: 'sub', min: 0 }));
      s.appendChild(propRow(L, base + 'opacity', { cls: 'sub', min: 0, max: 100 }));
    });
    body.appendChild(s);
  }
  function addMask(L, shape) { A.edit('添加蒙版', () => { const mk = M.newMask(shape, { size: [L.type === 'precomp' ? 960 : 600, 400] }); mk.open = true; L.masks.push(mk); }); A.emit('project'); }

  function effectSection(L, body) {
    const s = section('效果', [mini('+ 效果', '添加效果', (e) => addMenu('添加效果', Object.keys(M.EFFECTS).map((k) => ({ label: M.EFFECTS[k].name, run: () => { A.edit('添加效果', () => { const f = M.newEffect(k); f.open = true; L.effects.push(f); }); A.emit('project'); } })), e))]);
    L.effects.forEach((fx, i) => {
      const base = 'effects.' + i + '.params.';
      const r = el('div', { class: 'row' });
      r.append(el('span', { class: 'tw', text: fx.open ? '▾' : '▸', onclick: () => { fx.open = !fx.open; rebuild(); } }), UI.check('', fx.enabled, (v) => { A.edit('效果开关', () => { fx.enabled = v; }); A.changed('prop'); }), el('span', { class: 'lbl', text: fx.name }), mini('↑', '上移', () => moveFx(L, i, -1)), mini('↓', '下移', () => moveFx(L, i, 1)), mini('✕', '删除效果', () => { A.edit('删除效果', () => { L.effects.splice(i, 1); }); A.emit('project'); }));
      s.appendChild(r);
      if (fx.open) for (const k in fx.params) s.appendChild(propRow(L, base + k, { cls: 'sub' }));
    });
    body.appendChild(s);
  }
  function moveFx(L, i, d) { const j = i + d; if (j < 0 || j >= L.effects.length) return; A.edit('调整效果顺序', () => { const f = L.effects.splice(i, 1)[0]; L.effects.splice(j, 0, f); }); A.emit('project'); }
})();
