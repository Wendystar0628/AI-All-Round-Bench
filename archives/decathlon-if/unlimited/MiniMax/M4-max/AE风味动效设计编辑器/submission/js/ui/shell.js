/* 外壳：菜单栏、工具栏、项目面板（合成与空间场）、画布状态栏、状态栏、快捷键、合成设置与帮助 */
(function () {
  'use strict';
  const AE = window.AE, M = AE.Model, U = AE.U, A = AE.App, UI = AE.UI, el = UI.el, CV = AE.Canvas;
  const SH = (AE.Shell = {});
  let fieldSel = null, menuOpen = null;

  const TOOLS = [['select', 'select', '选择 / 移动（V）'], ['hand', 'hand', '抓手（H，或按住空格）'], ['anchor', 'anchor', '锚点（Y）：移动锚点而画面不动'], ['rotate', 'rotate', '旋转（R）'], ['scale', 'scale', '缩放（S）'], ['rect', 'rect', '矩形（Q）'], ['ellipse', 'ellipse', '椭圆（W）'], ['pen', 'pen', '钢笔（P）：单击加点，拖动出切线，双击或回车结束'], ['text', 'text', '文字（T）'], ['pin', 'pin', '图钉（N）：点击三维几何表面放置图钉']];
  const LAYER_TYPES = [['shape', '形状'], ['text', '文字'], ['geo', '三维几何'], ['null', '空对象'], ['camera', '摄像机'], ['light', '灯光'], ['particle', '粒子'], ['sound', '音色'], ['adjust', '调整层'], ['precomp', '预合成']];

  SH.init = () => {
    buildMenus(); buildToolbar(); buildStageBar();
    A.on('project', () => { renderProject(); renderToolbarInfo(); }); A.on('select', renderStatus); A.on('change', renderStatus); A.on('time', renderStatus); A.on('history', renderStatus); A.on('tool', syncTools); A.on('play', syncTools);
    renderProject(); renderStatus(); syncTools();
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', () => { AE.Sound.resume(); }, { once: false, capture: true });
  };

  /* ---------- 菜单 ---------- */
  function buildMenus() {
    const bar = document.getElementById('menubar');
    bar.textContent = '';
    bar.appendChild(el('span', { class: 'brand' }, ['锻字', el('small', { text: 'AE 风味动效设计编辑器' })]));
    const defs = [
      ['文件', () => [
        { label: '新建工程', kbd: 'Ctrl+N', run: confirmNew }, { label: '打开工程…', kbd: 'Ctrl+O', run: A.openProject }, { label: '保存工程', kbd: 'Ctrl+S', run: A.saveProject },
        { sep: 1 }, { label: '载入示例「锻字」', run: confirmDemo }, { label: '示例换字…', run: swapChar },
      ]],
      ['编辑', () => [
        { label: '撤销', kbd: 'Ctrl+Z', run: A.undo, disabled: !M.history.undo.length }, { label: '重做', kbd: 'Ctrl+Shift+Z', run: A.redo, disabled: !M.history.redo.length },
        { sep: 1 },
        { label: '复制关键帧', kbd: 'Ctrl+C', run: A.copyKeys, disabled: !A.keySel.length }, { label: '粘贴关键帧', kbd: 'Ctrl+V', run: A.pasteKeys, disabled: !A.clip },
        { label: '删除所选', kbd: 'Delete', run: deleteSel }, { label: '全选关键帧', kbd: 'Ctrl+A', run: () => AE.Timeline.selectAllKeys() },
        { sep: 1 },
        { label: '关键帧：缓入缓出', kbd: 'F9', run: () => A.setInterp('ease') }, { label: '关键帧：线性', run: () => A.setInterp('linear') }, { label: '关键帧：定格', run: () => A.setInterp('hold') },
      ]],
      ['图层', () => {
        const L = A.layer(), items = [{ head: '新建图层' }];
        for (const [t, n] of LAYER_TYPES) items.push({ label: n, run: () => A.addLayer(t) });
        items.push({ sep: 1 }, { label: '复制图层', kbd: 'Ctrl+D', run: A.duplicateLayers, disabled: !L }, { label: '删除图层', kbd: 'Delete', run: A.deleteLayers, disabled: !L });
        items.push({ label: '上移一层', kbd: 'Ctrl+]', run: () => A.moveLayer(L, -1), disabled: !L }, { label: '下移一层', kbd: 'Ctrl+[', run: () => A.moveLayer(L, 1), disabled: !L });
        items.push({ label: '预合成', kbd: 'Ctrl+Shift+C', run: A.precomp, disabled: !L });
        items.push({ sep: 1 }, { label: '文字 → 形状', run: () => A.textToShape(L), disabled: !L || L.type !== 'text' }, { label: '形状 → 三维实体', run: () => A.shapeToGeo(L), disabled: !L || L.type !== 'shape' }, { label: '几何 → 节点图', run: () => A.geoToNodes(L), disabled: !L || L.type !== 'geo' });
        return items;
      }],
      ['效果', () => [{ head: '添加到所选图层' }].concat(Object.keys(M.EFFECTS).map((k) => ({ label: M.EFFECTS[k].name, disabled: !A.layer(), run: () => { const L = A.layer(); A.edit('添加效果', () => { const f = M.newEffect(k); f.open = true; L.effects.push(f); }); A.emit('project'); } })))],
      ['视图', () => [
        { label: '适应窗口', kbd: 'Ctrl+0', run: CV.fit }, { label: '放大', kbd: 'Ctrl+=', run: () => zoom(1.25) }, { label: '缩小', kbd: 'Ctrl+-', run: () => zoom(0.8) },
        { sep: 1 },
        { label: (A.show.grid ? '✓ ' : '　') + '网格', run: () => toggleShow('grid') }, { label: (A.show.safe ? '✓ ' : '　') + '安全框', run: () => toggleShow('safe') },
        { label: (A.show.paths ? '✓ ' : '　') + '运动路径', run: () => toggleShow('paths') }, { label: (A.show.fields ? '✓ ' : '　') + '空间场范围', run: () => toggleShow('fields') }, { label: (A.show.gizmos ? '✓ ' : '　') + '灯光 / 摄像机 / 空对象', run: () => toggleShow('gizmos') }, { label: (A.show.allGizmos ? '✓ ' : '　') + '显示未选中图层的控件', run: () => toggleShow('allGizmos') },
        { sep: 1 }, { label: '最大化 / 还原节点面板', run: () => AE.NodeEditor.toggleMax('p-nodes') }, { label: '最大化 / 还原曲线面板', run: () => AE.NodeEditor.toggleMax('p-curves') },
      ]],
      ['窗口', () => [{ label: '重置布局', run: () => { document.documentElement.style.removeProperty('--tl-h'); document.documentElement.style.removeProperty('--left-w'); document.documentElement.style.removeProperty('--right-w'); for (const id of ['p-nodes', 'p-curves']) { const p = document.getElementById(id); p.classList.remove('max'); p.style.left = p.style.top = p.style.width = p.style.height = ''; } A.requestRender(); } }]],
      ['帮助', () => [{ label: '快捷键', run: helpKeys }, { label: '表达式参考', run: helpExpr }, { label: '关于', run: helpAbout }]],
    ];
    for (const [name, items] of defs) {
      const m = el('div', { class: 'menu' }), b = el('button', { text: name });
      const open = () => { UI.closeMenu(); for (const x of bar.querySelectorAll('.menu.open')) x.classList.remove('open'); m.classList.add('open'); menuOpen = m; const r = b.getBoundingClientRect(); UI.menu(items(), r.left, r.bottom + 2); };
      b.addEventListener('click', (e) => { e.stopPropagation(); if (m.classList.contains('open')) { UI.closeMenu(); m.classList.remove('open'); menuOpen = null; } else open(); });
      b.addEventListener('pointerenter', () => { if (menuOpen && menuOpen !== m) open(); });
      m.append(b);
      bar.appendChild(m);
    }
    bar.appendChild(el('span', { class: 'spacer' }), el('span', { class: 'hint', text: '空格 播放 · 拖动数值微调 · 右键查看更多' }));
    document.addEventListener('pointerdown', (e) => { if (menuOpen && !e.target.closest('.menu')) { menuOpen.classList.remove('open'); menuOpen = null; } });
    // 菜单关闭后清掉「已打开」状态，保证再次单击同一个菜单标题就能重新展开
    UI.onMenuClose = () => { for (const x of bar.querySelectorAll('.menu.open')) x.classList.remove('open'); menuOpen = null; };
  }
  function zoom(f) { const i = CV.info(); CV.zoomAt(i.W / 2, i.H / 2, f); }
  function toggleShow(k) { A.show[k] = !A.show[k]; A.requestRender(); }
  function deleteSel() { if (A.keySel.length) A.deleteKeys(); else if (A.pathEdit) { A.pathEdit = null; A.requestRender(); } else A.deleteLayers(); }
  // 会丢弃当前工程的操作先确认：示例工程没有未保存的修改时直接执行
  const isDemoUntouched = () => { const c = A.comp(); return M.project().name === '锻字' && M.project().comps.length === 1 && c && c.name === '锻字' && M.history.undo.length === 0 && !M.history.redo.length; };
  function confirmNew() { if (isDemoUntouched()) return newProject(); UI.confirm('新建工程', '当前工程的内容会被一个空工程替换，未保存的修改将丢失。', newProject); }
  function confirmDemo() { if (isDemoUntouched()) return loadDemo(); UI.confirm('载入示例', '当前工程会被示例「锻字」替换，未保存的修改将丢失。', () => loadDemo()); }
  function newProject() {
    A.pause();
    M.newProject(); M.project().name = '未命名工程';
    const c = M.newComp({ name: '合成 1', width: 1920, height: 1080, fps: 30, duration: 10 });
    AE.Particles.clear();
    A.time = 0; A.select([]); A.emit('project'); A.emit('time', 0); A.changed('new');
    UI.toast('已新建工程：' + c.name);
  }
  function loadDemo(char) {
    A.pause();
    AE.Demo.build({ char });
    AE.Particles.clear(); AE.Content.clearCache();
    M.resetHistory();
    A.time = 0; A.sel = []; A.keySel = []; A.propSel = [];
    const c = A.comp(), first = c.markers[0];
    if (first && first.layerId) A.sel = [first.layerId];
    A.view.zoom = 1; A.view.x = 0; A.view.y = 0;
    A.emit('project'); A.emit('select'); A.emit('time', 0); A.emit('view'); A.changed('demo');
  }
  SH.loadDemo = loadDemo;
  function swapChar() {
    const c = A.comp(), src = c.layers.find((l) => l.type === 'text' && l.name.indexOf('字符源') >= 0);
    UI.prompt('示例换字', '输入一个汉字（内置字体收录 GB2312 汉字）', src ? src.text.value : '锻', (v) => {
      v = (v || '').trim();
      if (!v) return;
      const miss = Array.from(v).filter((ch) => !AE.Font.has(ch));
      if (miss.length) { UI.toast('字体中没有：' + miss.join('') + '（可用范围见「属性」面板的字体说明）'); return; }
      if (src) { A.edit('修改文字', () => { src.text.value = v; }); A.emit('project'); UI.toast('已换成「' + v + '」，字形、字块、压痕与火星按新字重新生成'); }
      else loadDemo(v);
    });
  }

  /* ---------- 工具栏 ---------- */
  let mbBtn, playBtn, compInfo;
  function buildToolbar() {
    const tb = document.getElementById('toolbar');
    tb.textContent = '';
    for (const [id, icon, title] of TOOLS) { const b = el('button', { class: 'tool', title, data: { tool: id }, onclick: () => { A.tool = id; A.emit('tool'); } }); b.appendChild(UI.icon(icon)); tb.appendChild(b); }
    tb.appendChild(el('span', { class: 'tb-sep' }));
    const right = el('div', { class: 'tb-right' });
    compInfo = el('span', { class: 'tb-label' });
    mbBtn = el('button', { class: 'btn sm', text: '运动模糊', title: '合成运动模糊总开关（快门角度与取样数在合成设置中）', onclick: () => { const c = A.comp(); A.edit('运动模糊', () => { c.motionBlur.enabled = !c.motionBlur.enabled; }); A.emit('project'); } });
    const swap = el('button', { class: 'btn sm', text: '换字…', title: '把示例中的字换成另一个字', onclick: swapChar });
    playBtn = el('button', { class: 'btn primary', text: '▶ 播放', onclick: A.togglePlay });
    right.append(compInfo, mbBtn, swap, playBtn);
    tb.appendChild(right);
  }
  function renderToolbarInfo() { const c = A.comp(); if (!c) return; compInfo.textContent = c.name + ' · ' + c.width + '×' + c.height + ' · ' + c.fps + 'fps · ' + c.duration + 's'; mbBtn.classList.toggle('on', !!c.motionBlur.enabled); }
  function syncTools() {
    for (const b of document.querySelectorAll('#toolbar .tool')) b.classList.toggle('on', b.dataset.tool === A.tool);
    if (playBtn) { playBtn.textContent = A.playing ? '❚❚ 暂停' : '▶ 播放'; playBtn.classList.toggle('on', A.playing); }
  }

  /* ---------- 画布状态栏 ---------- */
  function buildStageBar() {
    const sb = document.getElementById('stage-bar');
    sb.textContent = '';
    const mk = (text, title, fn) => el('button', { class: 'mini', text, title, onclick: fn });
    sb.append(
      mk('−', '缩小', () => zoom(0.8)), mk('+', '放大', () => zoom(1.25)), mk('适应', '适应窗口（Ctrl+0）', CV.fit), el('span', { class: 'tb-sep' }),
      mk('网格', '显示网格', () => toggleShow('grid')), mk('安全框', '显示安全框', () => toggleShow('safe')), mk('路径', '显示运动路径', () => toggleShow('paths')), mk('场', '显示空间场范围', () => toggleShow('fields')), mk('辅助', '显示灯光 / 摄像机 / 空对象', () => toggleShow('gizmos')),
      el('span', { class: 'sp' }), mk('合成设置…', '尺寸、帧率、时长、工作区、运动模糊、环境', compSettings),
    );
  }

  /* ---------- 项目面板 ---------- */
  function renderProject() {
    const body = document.getElementById('project-body'), act = document.getElementById('project-actions');
    if (!body) return;
    const proj = M.project(), c = A.comp();
    body.textContent = ''; act.textContent = '';
    act.append(el('button', { class: 'mini', text: '+ 合成', title: '新建合成', onclick: () => A.newComp({ name: '合成 ' + (proj.comps.length + 1), width: 1920, height: 1080, fps: 30, duration: 10 }) }), el('button', { class: 'mini', text: '⚙', title: '合成设置', onclick: compSettings }));
    const tree = el('div', { class: 'tree' });
    tree.appendChild(el('div', { class: 'sec-title', text: '合成' }));
    for (const q of proj.comps) {
      const row = el('div', { class: 'row' + (q.id === c.id ? ' active' : '') });
      row.append(UI.icon('precomp'), el('span', { class: 'lbl', text: q.name, title: '双击打开' }), el('span', { class: 'cnt', text: q.width + '×' + q.height + ' · ' + q.fps + 'fps · ' + q.duration + 's · ' + q.layers.length + ' 层' }));
      row.addEventListener('dblclick', () => { if (q.id !== c.id) A.openComp(q.id); });
      row.addEventListener('click', () => { if (q.id !== c.id) A.openComp(q.id); });
      if (proj.comps.length > 1) row.appendChild(el('button', { class: 'kbtn', text: '✕', title: '删除合成', onclick: (e) => { e.stopPropagation(); UI.confirm('删除合成', '确定删除「' + q.name + '」及其图层？', () => { A.edit('删除合成', () => { proj.comps = proj.comps.filter((x) => x !== q); for (const k of proj.comps) for (const L of k.layers) if (L.type === 'precomp' && L.precomp.compId === q.id) L.precomp.compId = proj.comps[0].id; if (proj.activeComp === q.id) proj.activeComp = proj.comps[0].id; }); A.time = 0; A.select([]); A.emit('project'); A.emit('time', 0); A.changed('comp'); }); } }));
      tree.appendChild(row);
    }
    tree.appendChild(el('div', { class: 'sec-title' }, [el('span', { text: '空间场' }), el('span', { class: 'pa' }, [el('button', { class: 'mini', text: '+ 衰减', title: '新建距离衰减场', onclick: () => addField('falloff') }), el('button', { class: 'mini', text: '+ 噪声', title: '新建噪声场', onclick: () => addField('noise') }), el('button', { class: 'mini', text: '+ 旋涡', title: '新建旋涡场', onclick: () => addField('vortex') })])]));
    for (const f of proj.fields || []) {
      const row = el('div', { class: 'row' + (fieldSel === f.id ? ' sel' : '') });
      row.append(UI.icon('magnet'), el('span', { class: 'lbl', text: f.name }), el('button', { class: 'kbtn' + (f.visible ? ' on' : ''), title: '显示范围', onclick: (e) => { e.stopPropagation(); f.visible = !f.visible; A.changed('prop'); renderProject(); } }), el('button', { class: 'kbtn', text: '✕', title: '删除场', onclick: (e) => { e.stopPropagation(); A.edit('删除空间场', () => { proj.fields = proj.fields.filter((x) => x !== f); }); if (fieldSel === f.id) fieldSel = null; A.emit('project'); } }));
      row.addEventListener('click', () => { fieldSel = fieldSel === f.id ? null : f.id; renderProject(); });
      tree.appendChild(row);
      if (fieldSel === f.id) tree.appendChild(fieldEditor(f));
    }
    if (!(proj.fields || []).length) tree.appendChild(el('div', { class: 'note', style: { padding: '2px 8px' }, text: '空间场可同时作用于几何顶点（场变形）与粒子（力场）。' }));
    body.appendChild(tree);
  }
  function addField(type) { let f; A.edit('新建空间场', () => { f = M.newField(type, { position: [A.comp().width / 2, A.comp().height / 2, 0] }); M.project().fields.push(f); }); fieldSel = f.id; A.emit('project'); }
  function fieldEditor(f) {
    const box = el('div', { style: { padding: '2px 8px 6px 22px' } });
    const set = (k, v) => { const pr = f[k]; if (pr.keys) M.setKey(pr, A.snapT(A.time), v); else pr.v = v; A.changed('prop'); };
    const row = (label, node) => { const r = el('div', { class: 'row', style: { padding: 0 } }, [el('span', { class: 'lbl dim', text: label }), node]); box.appendChild(r); };
    const nameIn = el('input', { class: 'txt', value: f.name }); nameIn.addEventListener('keydown', (e) => e.stopPropagation()); nameIn.addEventListener('change', () => { f.name = nameIn.value; A.emit('project'); }); row('名称', nameIn);
    const nums = [['position', '位置'], ['radius', '半径'], ['strength', '强度']];
    if (f.type === 'falloff') nums.push(['falloff', '衰减'], ['direction', '方向']);
    if (f.type === 'noise') nums.push(['noiseScale', '噪声缩放'], ['noiseSpeed', '噪声速度']);
    if (f.type === 'vortex') nums.push(['axis', '轴'], ['falloff', '衰减']);
    for (const [k, label] of nums) { const v = M.evalProp(f, k, A.time); if (Array.isArray(v)) row(label, v.map((x, i) => UI.num({ value: x, step: 1, digits: 1, onBegin: A.begin, onEnd: () => A.commit('场参数'), onInput: (y) => { const nv = M.evalProp(f, k, A.time).slice(); nv[i] = y; set(k, nv); } }))); else row(label, UI.num({ value: v, step: k === 'noiseScale' ? 0.0005 : 1, digits: k === 'noiseScale' ? 4 : 1, onBegin: A.begin, onEnd: () => A.commit('场参数'), onInput: (y) => set(k, y) })); }
    if (f.type === 'noise') row('种子', UI.num({ value: f.seed, step: 1, digits: 0, onBegin: A.begin, onEnd: () => A.commit('场参数'), onInput: (y) => { f.seed = y; A.changed('prop'); } }));
    return box;
  }

  /* ---------- 状态栏 ---------- */
  function renderStatus() {
    const l = document.getElementById('status-left'), r = document.getElementById('status-right'), c = A.comp();
    if (!l || !c) return;
    const errs = M.errors.size + AE.Nodes.errors.size;
    l.textContent = '';
    if (errs) { l.appendChild(el('span', { class: 'bad', text: '⚠ ' + errs + ' 个表达式 / 节点错误（见属性面板底部）' })); }
    else l.appendChild(el('span', { class: 'ok', text: '● 就绪' }));
    const L = A.layer(), h = M.history;
    l.appendChild(el('span', { text: '　' + (A.playing ? '播放中' : '暂停') + ' · ' + U.timecode(A.time, c.fps) + ' / ' + U.timecode(c.duration, c.fps) + (A.exportMode ? ' · 逐帧导出模式' : '') }));
    r.textContent = (L ? '选中：' + L.name + '（' + M.TYPE_NAMES[L.type] + '）' : A.sel.length ? '选中 ' + A.sel.length + ' 个图层' : '未选中') + '　|　撤销 ' + h.undo.length + ' 步' + (h.undo.length ? '（' + h.undo[h.undo.length - 1].label + '）' : '') + '　重做 ' + h.redo.length + ' 步';
  }

  /* ---------- 合成设置 ---------- */
  function compSettings() {
    const c = A.comp();
    const f = {};
    const num = (k, label, step, digits, min) => { const r = el('div', { class: 'row' }, [el('span', { class: 'lbl', text: label }), UI.num({ value: c[k], step, digits, min, wide: true, onInput: (v) => { c[k] = v; A.changed('prop'); } })]); return r; };
    const nameIn = el('input', { class: 'txt', value: c.name });
    const body = el('div', null, [
      el('div', { class: 'row' }, [el('span', { class: 'lbl', text: '名称' }), nameIn]),
      num('width', '宽度', 10, 0, 16), num('height', '高度', 10, 0, 16), num('fps', '帧率', 1, 0, 1), num('duration', '时长（秒）', 1, 2, 0.1),
      num('workStart', '工作区开始', 0.1, 2, 0), num('workEnd', '工作区结束', 0.1, 2, 0.1),
      el('div', { class: 'row' }, [el('span', { class: 'lbl', text: '运动模糊' }), UI.check('启用', c.motionBlur.enabled, (v) => { c.motionBlur.enabled = v; A.changed('prop'); })]),
      el('div', { class: 'row' }, [el('span', { class: 'lbl', text: '快门角度 / 相位' }), UI.num({ value: c.motionBlur.angle, step: 15, digits: 0, min: 0, max: 720, onInput: (v) => { c.motionBlur.angle = v; A.changed('prop'); } }), UI.num({ value: c.motionBlur.phase, step: 15, digits: 0, min: -360, max: 360, onInput: (v) => { c.motionBlur.phase = v; A.changed('prop'); } })]),
      el('div', { class: 'row' }, [el('span', { class: 'lbl', text: '最大取样数' }), UI.num({ value: c.motionBlur.samples, step: 1, digits: 0, min: 1, max: 128, onInput: (v) => { c.motionBlur.samples = v; A.changed('prop'); } })]),
      el('div', { class: 'row' }, [el('span', { class: 'lbl', text: '环境光强度 / 旋转' }), UI.num({ value: c.env.intensity, step: 0.05, digits: 2, min: 0, onInput: (v) => { c.env.intensity = v; A.changed('prop'); } }), UI.num({ value: c.env.rotation, step: 5, digits: 0, onInput: (v) => { c.env.rotation = v; A.changed('prop'); } })]),
      el('p', { text: '运动模糊按快门区间内的实际运动取样；相对画面不动的内容保持清晰。' }),
    ]);
    UI.dialog({ title: '合成设置', body, width: 420, buttons: [{ label: '完成', primary: true, run: () => { c.name = nameIn.value.trim() || c.name; c.workEnd = Math.min(c.workEnd, c.duration); c.workStart = Math.min(c.workStart, c.workEnd); A.emit('project'); A.changed('prop'); } }] });
  }

  /* ---------- 帮助 ---------- */
  const keysTable = (rows) => el('div', null, rows.map(([k, d]) => el('div', { class: 'row' }, [el('span', { class: 'lbl', style: { flex: '0 0 150px' } }, [el('kbd', { text: k })]), el('span', { text: d })])));
  function helpKeys() { UI.dialog({ title: '快捷键', width: 480, body: keysTable([['空格', '播放 / 暂停'], ['← →', '逐帧（Shift 为 10 帧）'], ['Home / End', '跳到开头 / 工作区结尾'], ['J / K', '上一个 / 下一个关键帧'], ['V H Y R S', '选择、抓手、锚点、旋转、缩放'], ['Q W P T N', '矩形、椭圆、钢笔、文字、图钉'], ['F9', '所选关键帧缓入缓出'], ['Ctrl+Z / Ctrl+Shift+Z', '撤销 / 重做'], ['Ctrl+C / Ctrl+V', '复制 / 粘贴关键帧'], ['Ctrl+D', '复制图层'], ['Ctrl+Shift+C', '预合成'], ['Delete', '删除关键帧或图层'], ['Ctrl+A', '全选关键帧'], ['Ctrl+0 / Ctrl+= / Ctrl+-', '画布适应 / 放大 / 缩小'], ['M', '在播放头处添加标记'], ['Alt+[ / Alt+]', '图层入点 / 出点设为播放头'], ['Ctrl+[ / Ctrl+]', '图层下移 / 上移'], ['Ctrl+S / Ctrl+O / Ctrl+N', '保存 / 打开 / 新建工程'], ['Ctrl+G / Ctrl+Shift+G', '节点成组 / 解组（节点面板内）'], ['Esc / Enter', '取消 / 结束钢笔路径']]) }); }
  function helpExpr() { UI.dialog({ title: '表达式参考', width: 560, body: el('div', null, [
    el('p', { text: '可动画属性都可以用表达式替代或叠加关键帧（属性行右侧的 ƒx）。支持多条语句（分号分隔）与局部变量。' }),
    el('p', { html: '<b>时间与取值</b>：<kbd>time</kbd> <kbd>value</kbd> <kbd>index</kbd> <kbd>valueAtTime(t)</kbd> <kbd>key(i)</kbd> <kbd>numKeys</kbd>' }),
    el('p', { html: '<b>随机与循环</b>：<kbd>wiggle(频率, 幅度)</kbd>（可复现） <kbd>random()</kbd> <kbd>loopOut("cycle")</kbd> <kbd>loopOut("pingpong")</kbd> <kbd>loopIn()</kbd>' }),
    el('p', { html: '<b>插值</b>：<kbd>linear(t, a, b, c, d)</kbd> <kbd>ease()</kbd> <kbd>easeIn()</kbd> <kbd>easeOut()</kbd> <kbd>clamp()</kbd> <kbd>smooth()</kbd>' }),
    el('p', { html: '<b>引用</b>：<kbd>thisLayer.transform.position</kbd> <kbd>thisComp.layer("控制器").transform.rotation</kbd> <kbd>effect("热度")(1)</kbd> <kbd>thisLayer.geometry.extrudeDepth</kbd> <kbd>thisLayer.materialOption.roughness</kbd>' }),
    el('p', { html: '<b>向量</b>：<kbd>value[0]</kbd> <kbd>position.x</kbd> <kbd>length()</kbd> <kbd>add()</kbd> <kbd>sub()</kbd> <kbd>mul()</kbd> <kbd>normalize()</kbd>，以及 <kbd>Math</kbd> 的全部函数。' }),
    el('p', { text: '引用按依赖求值；出现循环引用或错误时，属性面板底部会给出提示，并退回关键帧值。' }),
  ]) }); }
  function helpAbout() { const m = AE.Font.meta || {}; UI.dialog({ title: '关于', width: 460, body: el('div', null, [el('p', { text: '锻字 · AE 风味动效设计编辑器。全部画面由工程数据实时生成：WebGL 2 渲染、程序化几何、确定性粒子模拟、内置合成音色。' }), el('p', { text: '内置字体：' + (m.name || '') + '（' + (m.license || '') + '），' + (m.range || '') + '。' }), el('p', { text: '工程文件为 JSON（.aeproj.json），可保存后重新打开，取样结果一致。' })]) }); }

  /* ---------- 快捷键 ---------- */
  function onKey(e) {
    if (UI.isTyping(e)) return;
    if (e.target && e.target.closest && e.target.closest('.node-view')) return;
    const k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey, L = A.layer();
    const done = (fn) => { e.preventDefault(); fn(); };
    if (ctrl && k === 'z') done(() => (e.shiftKey ? A.redo() : A.undo()));
    else if (ctrl && k === 'y') done(A.redo);
    else if (ctrl && k === 's') done(A.saveProject);
    else if (ctrl && k === 'o') done(A.openProject);
    else if (ctrl && k === 'n') done(confirmNew);
    else if (ctrl && k === 'c') { if (A.keySel.length) done(A.copyKeys); }
    else if (ctrl && k === 'v') { if (A.clip) done(A.pasteKeys); }
    else if (ctrl && k === 'd') done(A.duplicateLayers);
    else if (ctrl && e.shiftKey && k === 'c') done(A.precomp);
    else if (ctrl && k === 'a') done(() => AE.Timeline.selectAllKeys());
    else if (ctrl && k === '0') done(CV.fit);
    else if (ctrl && (k === '=' || k === '+')) done(() => zoom(1.25));
    else if (ctrl && k === '-') done(() => zoom(0.8));
    else if (ctrl && k === ']' && L) done(() => A.moveLayer(L, -1));
    else if (ctrl && k === '[' && L) done(() => A.moveLayer(L, 1));
    else if (e.altKey && k === '[' && L) done(() => { const c = A.comp(); A.edit('设置入点', () => { L.in = Math.min(A.snapT(A.time), L.out - 1 / c.fps); }); A.emit('project'); });
    else if (e.altKey && k === ']' && L) done(() => { const c = A.comp(); A.edit('设置出点', () => { L.out = Math.max(A.snapT(A.time), L.in + 1 / c.fps); }); A.emit('project'); });
    else if (ctrl) return;
    else if (k === ' ') done(A.togglePlay);
    else if (k === 'home') done(() => A.setTime(0));
    else if (k === 'end') done(() => A.setTime(A.comp().workEnd));
    else if (k === 'arrowleft') done(() => A.step(e.shiftKey ? -10 : -1));
    else if (k === 'arrowright') done(() => A.step(e.shiftKey ? 10 : 1));
    else if (k === 'j' || k === 'pageup') done(() => AE.Timeline.gotoKeyAny(-1));
    else if (k === 'k' || k === 'pagedown') done(() => AE.Timeline.gotoKeyAny(1));
    else if (k === 'delete' || k === 'backspace') done(deleteSel);
    else if (k === 'f9') done(() => A.setInterp('ease'));
    else if (k === 'escape') done(() => { if (CV.isPen()) CV.cancelPen(); else if (A.pathEdit) { A.pathEdit = null; A.requestRender(); } else A.select([]); });
    else if (k === 'enter') { if (CV.isPen()) done(CV.finishPen); }
    else if (k === 'm') done(() => A.addMarker(A.snapT(A.time)));
    else { const t = TOOLS.find((q) => q[0] === k); if (t) done(() => { A.tool = t[0]; A.emit('tool'); }); }
  }
})();
