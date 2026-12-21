/* 外壳：菜单栏、底部视图标签、项目面板、状态栏、提示 */
(function () {
  'use strict';
  const FM = window.FM, U = FM.U, M = FM.M, E = FM.E, D = FM.DOM, P = FM.Props, N = FM.N, T = FM.T, Tone = FM.Tone;
  const Sh = FM.Shell = {};
  let menuEl, tabsEl, statusEl, toastTimer = null, lastMs = 0;

  Sh.init = function (me, te) {
    menuEl = me; tabsEl = te;
    const brand = D.add(menuEl, 'div', 'brand');
    D.add(brand, 'span', 'brand-mark', '砧');
    D.add(brand, 'span', 'brand-name', '动效设计编辑器');
    const defs = [
      ['文件', () => [
        { label: '新建工程…', fn: () => App.newProject() },
        { label: '载入示例「锻字」', fn: () => { App.begin(); App.loadDemo(); } },
        { sep: true },
        { label: '打开保存的工程', fn: () => App.openSaved() },
        { label: '导入工程文件…', fn: () => App.importFile() },
        { label: '保存工程', key: 'Ctrl+S', fn: () => App.save() },
        { label: '导出工程文件…', fn: () => App.exportFile() },
      ]],
      ['编辑', () => [
        { label: '撤销', key: 'Ctrl+Z', fn: () => App.undo() },
        { label: '重做', key: 'Ctrl+Shift+Z', fn: () => App.redo() },
        { sep: true },
        { label: '复制关键帧 / 图层', key: 'Ctrl+C', fn: () => App.copyKeys() },
        { label: '粘贴', key: 'Ctrl+V', fn: () => App.pasteKeys() },
        { label: '删除所选', key: 'Delete', fn: () => { if (!App.deleteKeys()) App.deleteLayers(); } },
        { sep: true },
        { label: '全选图层', key: 'Ctrl+A', fn: () => App.select(App.comp.layers.map((l) => l.id)) },
      ]],
      ['合成', () => [
        { label: '新建合成…', fn: () => App.newComp() },
        { label: '合成设置…', fn: () => { App.select([]); } },
        { label: '预合成所选图层…', key: 'Ctrl+Shift+C', fn: () => App.precomposeDialog() },
        { sep: true },
        { label: '新建图层', sub: App.layerMenu().slice(0, 10) },
      ]],
      ['图层', () => [
        { label: '新建图层', sub: App.layerMenu().slice(0, 10) },
        { sep: true },
        { label: '复制图层', key: 'Ctrl+D', fn: () => App.duplicateLayers() },
        { label: '删除图层', key: 'Delete', fn: () => App.deleteLayers() },
        { label: '上移一层', fn: () => App.moveLayer(null, -1) },
        { label: '下移一层', fn: () => App.moveLayer(null, 1) },
        { sep: true },
        { label: '切换三维图层', fn: () => App.commit(() => { App.sel.layerIds.forEach((id) => { const l = M.layerById(App.comp, id); if (l) l.threeD = !l.threeD; }); }) },
        { label: '切换运动模糊', fn: () => App.commit(() => { App.sel.layerIds.forEach((id) => { const l = M.layerById(App.comp, id); if (l) l.motionBlur = !l.motionBlur; }); }) },
        { label: '文字转为形状', fn: () => { const l = M.layerById(App.comp, App.sel.layerIds[0]); if (l && l.type === 'text') App.textToShape(l); else App.toast('请选中一个文字图层'); } },
      ]],
      ['效果', () => Object.keys(M.EFFECT_DEFS).map((k) => ({ label: M.EFFECT_DEFS[k].name, fn: () => { const l = M.layerById(App.comp, App.sel.layerIds[0]); if (l) App.addEffect(l, k); else App.toast('请先选中图层'); } }))],
      ['视图', () => [
        { label: '适应窗口', key: 'Ctrl+0', fn: () => FM.Canvas.fit() },
        { label: '放大', key: 'Ctrl+=', fn: () => { App.view.zoom *= 1.25; App.view.autoFit = false; App.requestRender(); } },
        { label: '缩小', key: 'Ctrl+-', fn: () => { App.view.zoom /= 1.25; App.view.autoFit = false; App.requestRender(); } },
        { sep: true },
        { label: '活动摄像机视图', fn: () => { App.view.mode = 'camera'; App.changed('view'); } },
        { label: '自由视角', fn: () => { App.view.mode = 'free'; if (!App.view.freeCam) FM.Canvas.initFreeCam(); App.changed('view'); } },
        { label: '显示辅助元素', fn: () => { App.view.gizmos = !App.view.gizmos; App.requestRender(); } },
        { label: '透明网格背景', fn: () => { App.view.checker = !App.view.checker; App.requestRender(); } },
        { sep: true },
        { label: '时间轴', fn: () => App.showTab('timeline') },
        { label: '曲线视图', fn: () => App.showTab('curve') },
        { label: '节点视图', fn: () => App.showTab('nodes') },
      ]],
      ['帮助', () => [
        { label: '快捷键…', fn: () => Sh.shortcuts() },
        { label: '关于', fn: () => Sh.about() },
      ]],
    ];
    defs.forEach((d) => {
      const m = D.add(menuEl, 'div', 'menu'); D.add(m, 'span', null, d[0]);
      D.on(m, 'click', (e) => { const r = m.getBoundingClientRect(); D.menu(d[1](), r.left, r.bottom); });
    });
    const right = D.add(menuEl, 'div', 'menu-right');
    D.add(right, 'span', 'chip', '示例：锻字 · 15 秒');
    D.add(right, 'span', 'chip dim', 'WebGL 2');
    // 底部标签
    [['timeline', '时间轴'], ['curve', '曲线'], ['nodes', '节点']].forEach((t) => {
      const b = D.add(tabsEl, 'button', 'tab', t[1]); b.dataset.tab = t[0];
      D.on(b, 'click', () => App.showTab(t[0]));
    });
    const sp = D.add(tabsEl, 'span', 'tab-sp');
    const hint = D.add(tabsEl, 'span', 'tab-hint', '空格 播放/暂停 · F9 缓入缓出 · Ctrl+Shift+C 预合成 · Ctrl+Z 撤销 · V/H/Z/Y/G/Q/W/T/P/C 工具');
    void sp; void hint;
    Sh.syncTabs();
  };
  Sh.syncTabs = function () {
    const tab = App.ui.tab;
    tabsEl.querySelectorAll('.tab').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
    ['timeline', 'curve', 'nodes'].forEach((k) => { const el = document.getElementById('p-' + k); if (el) el.style.display = k === tab ? '' : 'none'; });
  };

  Sh.renderProject = function (el) {
    D.clear(el);
    const p = App.project;
    const head = D.add(el, 'div', 'panel-head');
    const nm = D.add(head, 'input', 'layer-name'); nm.value = p.name || '未命名工程'; nm.spellcheck = false;
    D.on(nm, 'keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') nm.blur(); });
    D.on(nm, 'change', () => { App.begin(); p.name = nm.value; App.changed(); App.end(); });
    const body = D.add(el, 'div', 'panel-body');
    const sec = (title, action) => { const h = D.add(body, 'div', 'sec-head'); D.add(h, 'span', null, title); if (action) { const b = D.add(h, 'button', 'btn mini', action.label); D.on(b, 'click', action.fn); } return D.add(body, 'div', 'sec'); };
    const c1 = sec('合成（' + p.comps.length + '）', { label: '＋ 新建', fn: () => App.newComp() });
    p.comps.forEach((c) => {
      const it = D.add(c1, 'div', 'item' + (c.id === p.activeCompId ? ' on' : ''));
      const ic = D.add(it, 'span', 'item-ico'); ic.appendChild(D.icon('layers'));
      const tx = D.add(it, 'span', 'item-tx'); D.add(tx, 'span', 'item-name', c.name); D.add(tx, 'span', 'item-sub', c.width + '×' + c.height + ' · ' + c.fps + 'fps · ' + U.fmt(c.duration, 1) + 's · ' + c.layers.length + ' 图层');
      const tools = D.add(it, 'span', 'item-tools');
      const dup = D.btn(tools, 'copy', '复制合成', 'mini'); D.on(dup, 'click', (e) => { e.stopPropagation(); App.duplicateComp(c.id); });
      const del = D.btn(tools, 'trash', '删除合成', 'mini'); D.on(del, 'click', (e) => { e.stopPropagation(); App.deleteComp(c.id); });
      D.on(it, 'click', () => { if (c.id !== p.activeCompId) App.openComp(c.id); });
    });
    const comp = App.comp;
    const c2 = sec('当前合成内容');
    const rows = [['图层', comp.layers.length + ' 个'], ['程序节点', comp.nodeGraph.nodes.length + ' 个 · ' + comp.nodeGraph.edges.length + ' 条连线'], ['空间场', comp.fields.length + ' 个'], ['运动模糊', comp.motionBlur.enabled ? '开 · ' + comp.motionBlur.samples + ' 取样 · 快门 ' + comp.motionBlur.shutterAngle + '°' : '关']];
    rows.forEach((r) => { const x = D.add(c2, 'div', 'kv'); D.add(x, 'span', 'k', r[0]); D.add(x, 'span', 'v', r[1]); });
    const c3 = sec('可用字体（系统字体）');
    T.FONTS.forEach((f) => { const x = D.add(c3, 'div', 'kv'); D.add(x, 'span', 'k', f.name); D.add(x, 'span', 'v', f.range); });
    const c4 = sec('内置音色');
    D.add(c4, 'div', 'hint', Tone.PRESETS.map((x) => x.name).join(' · '));
  };

  Sh.renderStatus = function (el, ms) {
    if (ms !== undefined) lastMs = ms;
    const comp = App.comp;
    if (!el || !comp) return;
    if (!el._built) {
      D.clear(el);
      el._left = D.add(el, 'span', 'st-l'); el._mid = D.add(el, 'span', 'st-m'); el._right = D.add(el, 'span', 'st-r');
      el._meter = D.add(el, 'span', 'meter'); el._bar = D.add(el._meter, 'span', 'meter-bar');
      el._built = true;
    }
    const hints = { select: '选择：拖动移动，拖角点缩放，拖顶部圆点旋转；双击形状进入路径编辑', hand: '平移视图（按住空格也可）', zoom: '点击放大，Alt+点击缩小；滚轮缩放', anchor: '锚点：拖动锚点，图层在画面上的位置不变', pen: '钢笔：点击添加节点，拖动拉出切线；点击首节点闭合；Enter 结束', rect: '拖动创建矩形图层', ellipse: '拖动创建椭圆图层', text: '点击创建文字图层', pin: '图钉：点击三维几何体表面添加图钉', orbit: '环绕：拖动旋转自由视角，滚轮推拉' };
    el._left.textContent = (App.playing ? '▶ 播放中 · ' : '') + (hints[App.tool] || '');
    const sel = App.sel.layerIds.map((id) => M.layerById(comp, id)).filter(Boolean);
    let mid = sel.length === 0 ? '未选择图层 · 合成「' + comp.name + '」' : sel.length === 1 ? sel[0].name + ' · ' + M.LAYER_TYPES[sel[0].type] : '已选 ' + sel.length + ' 个图层';
    if (App.sel.keys.length) mid += ' · ' + App.sel.keys.length + ' 个关键帧';
    if (App.ui.pathEdit) mid += ' · 路径编辑中';
    const errs = E.collectErrors(sel.length ? sel : comp.layers);
    if (errs.length) mid += ' · ⚠ ' + errs[0];
    el._mid.textContent = mid;
    el._mid.classList.toggle('err', errs.length > 0);
    const st = FM.R.stats || {};
    el._right.textContent = '渲染 ' + U.fmt(lastMs, 1) + ' ms · 取样 ' + (st.samples || 1) + ' · ' + (FM.R.msaa ? 'MSAA×' + FM.R.samples : '无 MSAA') + (FM.R.hdr ? ' · HDR' : '');
    let lv = 0;
    if (comp.layers.some((l) => l.type === 'tone' && l.enabled)) { try { lv = Tone.levelAt(comp, App.time); } catch (e) { lv = 0; } }
    el._bar.style.width = Math.round(U.clamp(Math.sqrt(lv) * 1.4, 0, 1) * 100) + '%';
  };
  Sh.toast = function (msg) {
    let t = document.querySelector('.toast');
    if (!t) t = D.add(document.body, 'div', 'toast');
    t.textContent = msg; t.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('on'), 2600);
  };
  Sh.shortcuts = function () {
    const ov = D.add(document.body, 'div', 'modal');
    const box = D.add(ov, 'div', 'modal-box wide');
    D.add(box, 'div', 'modal-title', '快捷键');
    const g = D.add(box, 'div', 'keys');
    [['空格', '播放 / 暂停'], ['Home / End', '跳到开始 / 结束'], ['PageUp / PageDown', '下一帧 / 上一帧'], ['F9', '缓入缓出（Shift 缓入，Ctrl+Shift 缓出）'], ['Ctrl+Z / Ctrl+Shift+Z', '撤销 / 重做'], ['Ctrl+Shift+C', '预合成'], ['Ctrl+D', '复制图层或节点'], ['Ctrl+C / Ctrl+V', '复制 / 粘贴关键帧或图层'], ['Delete', '删除关键帧、路径节点或图层'], ['Alt+拖动关键帧', '按比例拉伸时间'], ['Ctrl+滚轮', '缩放时间轴（画布上滚轮缩放画面）'], ['V H Z Y G Q W T P C', '选择 / 平移 / 缩放 / 锚点 / 钢笔 / 矩形 / 椭圆 / 文字 / 图钉 / 环绕'], ['[ / ]', '在播放头处设置入点 / 出点'], ['Alt+=', '为所选属性添加表达式'], ['Esc', '退出路径编辑或钢笔']].forEach((r) => { const x = D.add(g, 'div', 'key-row'); D.add(x, 'span', 'kk', r[0]); D.add(x, 'span', null, r[1]); });
    const row = D.add(box, 'div', 'modal-row'); const ok = D.add(row, 'button', 'btn primary', '知道了'); D.on(ok, 'click', () => ov.remove());
  };
  Sh.about = function () {
    const ov = D.add(document.body, 'div', 'modal');
    const box = D.add(ov, 'div', 'modal-box wide');
    D.add(box, 'div', 'modal-title', '砧 · AE 风味动效设计编辑器');
    D.add(box, 'div', 'modal-msg', '合成与图层为骨架的动效设计编辑器。画布预览与逐帧导出使用 WebGL 2 渲染；几何、变形、粒子与渲染共用同一份工程数据。示例「锻字」全部由本编辑器的图层、节点、关键帧、表达式、材质与模拟生成。');
    const row = D.add(box, 'div', 'modal-row'); const ok = D.add(row, 'button', 'btn primary', '关闭'); D.on(ok, 'click', () => ov.remove());
  };
})();
