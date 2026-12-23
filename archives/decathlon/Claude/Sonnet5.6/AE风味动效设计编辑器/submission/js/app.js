// 应用装配：布局、渲染循环、播放与音频同步、工程读写、菜单
import { store } from './core/store.js';
import { isProp } from './core/anim.js';
import { evalNode } from './geom/nodes.js';
import { textParams } from './geom/geometry.js';
import { textContours } from './text/text.js';
import { loadFonts, setFontListener, ensureStrokes } from './text/fonts.js';
import { renderAudio, AudioPlayer } from './audio/synth.js';
import { clearGeomCache } from './geom/nodes.js';
import { newProject, EFFECTS, BLEND_MODES, MATTE_MODES } from './core/project.js';
import { h, clear, icon, menu, modal, toast } from './ui/dom.js';
import * as A from './ui/actions.js';
import { Viewport } from './ui/viewport.js';
import { Timeline, animPaths } from './ui/timeline.js';
import { Inspector } from './ui/inspector.js';
import { NodeEditor } from './ui/nodeeditor.js';
import { ProjectPanel, compDialog } from './ui/panels.js';
import { installShortcuts, SHORTCUTS } from './ui/shortcuts.js';
import { buildDemo, setDemoChar } from './demo/demo.js';
import { installExport } from './export.js';

const TOOLS = [['select', 'select', '选择工具（V）'], ['hand', 'hand', '抓手（H 或按住空格）'], ['zoom', 'zoom', '缩放（Z）'], ['rotate', 'rotate', '旋转（W）'], ['anchor', 'anchor', '锚点（Y）'], null, ['rect', 'rect', '矩形／蒙版（Q）'], ['ellipse', 'ellipse', '椭圆／蒙版（Q）'], ['pen', 'pen', '钢笔（G）'], ['text', 'text', '文字（Shift+T）'], null, ['camera', 'camera', '摄像机：环绕／平移／推拉（C）'], ['pin', 'pin', '图钉（Ctrl+P）']];
const STORAGE = 'ae-flavor-editor.project';

class App {
  constructor() {
    this.tab = 'timeline';
    this.loop = true;
    this.dirtyRender = true;
    this.dirtyUI = true;
    this.renderDone = false;
    this.player = new AudioPlayer();
    this.player.muted = new URLSearchParams(location.search).has('mute');
    this.audioKey = '';
    this.audioReady = false;
    this.focusArea = 'canvas';
    this.ready = new Promise((res) => { this.resolveReady = res; });
  }
  async start() {
    const root = document.getElementById('app');
    const boot = document.getElementById('boot');
    try {
      await loadFonts();
      await document.fonts.load('14px "Noto Sans SC UI"').catch(() => {});
    } catch (e) {
      if (boot) boot.textContent = `字体载入失败：${e.message}。请通过本地静态服务器打开本页面。`;
      throw e;
    }
    this.viewport = null;
    this.buildLayout(root);
    // 节点输出供表达式读取
    store.scene.nodeOutput = (comp, nodeId, port, t) => evalNode(store.scene, comp, nodeId, port, t);
    setFontListener(() => { clearGeomCache(); this.viewport.renderer.particles.clear(); store.touch('font'); });
    store.on('change', (what) => this.onChange(what));
    store.on('time', () => this.onTime());
    store.on('selection', () => this.onSelection());
    store.on('history', () => this.updateTop());
    installShortcuts(this);
    installExport(this);
    await this.loadDemo(false);
    if (boot) boot.remove();
    this.loopFrame = this.loopFrame.bind(this);
    requestAnimationFrame(this.loopFrame);
    this.resolveReady();
    window.__app = this;
    window.__store = store;
  }
  buildLayout(root) {
    this.viewport = new Viewport(this);
    this.timeline = new Timeline(this);
    this.inspector = new Inspector(this);
    this.nodes = new NodeEditor(this);
    this.project = new ProjectPanel(this);
    this.topbar = h('header', { class: 'topbar' });
    this.tabs = h('div', { class: 'tabs', role: 'tablist' });
    this.bottomBody = h('div', { class: 'bottom-body' }, this.timeline.el, this.nodes.el);
    this.splitter = h('div', { class: 'splitter', title: '拖动调整高度' });
    this.bottom = h('section', { class: 'bottom' }, this.splitter, this.tabs, this.bottomBody);
    this.main = h('main', { class: 'workspace' }, this.project.el, this.viewport.el, this.inspector.el, this.bottom);
    clear(root).append(this.topbar, this.main);
    const h0 = Math.round(Math.max(230, Math.min(420, innerHeight * 0.34)));
    this.main.style.setProperty('--bottom', `${h0}px`);
    this.splitter.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      const y0 = e.clientY, b0 = this.bottom.offsetHeight;
      const move = (ev) => { this.main.style.setProperty('--bottom', `${Math.max(160, Math.min(innerHeight - 260, b0 + y0 - ev.clientY))}px`); this.timeline.draw(); this.invalidate(); };
      const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); };
      addEventListener('pointermove', move); addEventListener('pointerup', up);
    });
    this.viewport.el.addEventListener('pointerdown', () => { this.focusArea = 'canvas'; }, true);
    this.bottom.addEventListener('pointerdown', () => { this.focusArea = this.tab === 'nodes' ? 'nodes' : 'timeline'; }, true);
    // 从项目面板拖合成到画布或时间轴
    for (const target of [this.viewport.el, this.timeline.el]) {
      target.addEventListener('dragover', (e) => { if ([...e.dataTransfer.types].includes('text/comp')) e.preventDefault(); });
      target.addEventListener('drop', (e) => { const id = e.dataTransfer.getData('text/comp'); if (id) { e.preventDefault(); A.addPrecompLayer(id); this.refresh(); } });
    }
    this.buildTop();
    this.showTab('timeline');
    addEventListener('resize', () => { this.refresh(); });
    addEventListener('beforeunload', (e) => { if (store.dirty && !store.exporting) { e.preventDefault(); e.returnValue = ''; } });
    addEventListener('error', (e) => toast(`出错了：${e.message}`, 'warn'));
  }
  buildTop() {
    clear(this.topbar);
    const menuBtn = (label, items) => h('button', { class: 'menu-btn', type: 'button', onclick: (e) => { const r = e.currentTarget.getBoundingClientRect(); menu(r.left, r.bottom + 2, items()); } }, label);
    this.toolBtns = new Map();
    const tools = h('div', { class: 'tools', role: 'toolbar', 'aria-label': '工具' }, TOOLS.map((t) => {
      if (!t) return h('span', { class: 'tool-sep' });
      const [id, ic, title] = t;
      const b = h('button', { class: 'icon-btn', type: 'button', title, 'aria-label': title, onclick: () => { store.view.tool = id; this.toolChanged(); } }, icon(ic, 15));
      this.toolBtns.set(id, b);
      return b;
    }));
    this.shapeSel = h('select', { class: 'vp-select', title: '矩形工具绘制的图形种类', onchange: () => { this.viewport.shapeKind = this.shapeSel.value; store.view.tool = 'rect'; this.toolChanged(); } }, [['rect', '矩形'], ['polygon', '多边形'], ['star', '星形']].map(([v, l]) => h('option', { value: v }, l)));
    this.maskBtn = h('button', { class: 'chip', type: 'button', title: '开启后，在形状图层上绘制也生成蒙版', onclick: () => { this.viewport.maskMode = !this.viewport.maskMode; this.maskBtn.classList.toggle('on', this.viewport.maskMode); } }, '蒙版模式');
    this.undoBtn = h('button', { class: 'icon-btn', type: 'button', title: '撤销（Ctrl+Z）', 'aria-label': '撤销', onclick: () => this.undo() }, icon('undo', 15));
    this.redoBtn = h('button', { class: 'icon-btn', type: 'button', title: '重做（Ctrl+Shift+Z）', 'aria-label': '重做', onclick: () => this.redo() }, icon('redo', 15));
    this.titleEl = h('div', { class: 'proj-title' });
    this.topbar.append(
      h('div', { class: 'brand' }, h('span', { class: 'brand-mark' }), '锻帧'),
      menuBtn('文件', () => this.fileMenu()),
      menuBtn('编辑', () => this.editMenu()),
      menuBtn('合成', () => this.compMenu()),
      menuBtn('图层', () => this.layerMenu()),
      menuBtn('动画', () => this.animMenu()),
      menuBtn('视图', () => this.viewMenu()),
      menuBtn('帮助', () => [{ label: '快捷键一览', action: () => this.showShortcuts() }, { label: '关于与字体许可', action: () => this.showAbout() }]),
      h('span', { class: 'top-sep' }), tools, this.shapeSel, this.maskBtn,
      h('span', { class: 'top-sep' }), this.undoBtn, this.redoBtn,
      h('span', { class: 'spacer' }),
      h('button', { class: 'chip demo-chip', type: 'button', title: '更换示例中被锻造的汉字，笔画、厚块、凹陷与火星随之重新生成', onclick: () => this.changeChar() }, '换个字锻造'),
      this.titleEl,
    );
    this.toolChanged();
    this.updateTop();
  }
  updateTop() {
    this.titleEl.textContent = `${store.project.name}${store.dirty ? ' •' : ''}`;
    this.undoBtn.disabled = !store.undoStack.length;
    this.redoBtn.disabled = !store.redoStack.length;
    const u = store.undoStack[store.undoStack.length - 1], r = store.redoStack[store.redoStack.length - 1];
    this.undoBtn.title = u ? `撤销「${u.label}」（Ctrl+Z）` : '撤销（Ctrl+Z）';
    this.redoBtn.title = r ? `重做「${r.label}」（Ctrl+Shift+Z）` : '重做（Ctrl+Shift+Z）';
  }
  toolChanged() {
    for (const [id, b] of this.toolBtns) { b.classList.toggle('on', id === store.view.tool); b.setAttribute('aria-pressed', String(id === store.view.tool)); }
    if (store.view.tool !== 'pen' && this.viewport.penPath) this.viewport.finishPen(false);
    this.invalidate();
  }
  showTab(tab) {
    this.tab = tab;
    clear(this.tabs);
    for (const [id, label] of [['timeline', '时间轴'], ['graph', '曲线'], ['nodes', '节点']]) this.tabs.append(h('button', { class: `tab${tab === id ? ' on' : ''}`, type: 'button', role: 'tab', 'aria-selected': String(tab === id), onclick: () => this.showTab(id) }, label));
    this.timeline.el.style.display = tab === 'nodes' ? 'none' : '';
    this.nodes.el.style.display = tab === 'nodes' ? '' : 'none';
    if (tab !== 'nodes') this.timeline.setView(tab === 'graph' ? 'graph' : 'tracks');
    this.refresh();
    if (tab === 'nodes') requestAnimationFrame(() => { this.nodes.refresh(true); this.nodes.frameAll(); });
  }

  // ---------- 刷新 ----------
  invalidate() { this.dirtyRender = true; }
  refresh() { this.dirtyUI = true; this.dirtyRender = true; }
  onChange(what) {
    this.refresh();
    if (what !== 'layout') this.scheduleAudio();
  }
  onTime() { this.refresh(); }
  onSelection() {
    if (this.viewport.editPathLayer && !store.selection.includes(this.viewport.editPathLayer)) this.viewport.editPathLayer = null;
    store.focusProps = store.focusProps.filter((f) => store.selection.includes(f.o));
    this.refresh();
    const id = store.selection[store.selection.length - 1];
    if (id) requestAnimationFrame(() => this.timeline.reveal(id));
  }
  refreshUI() {
    this.dirtyUI = false;
    this.project.refresh();
    this.viewport.updateCrumb();
    this.timeline.refresh();
    this.inspector.refresh();
    if (this.tab === 'nodes') this.nodes.refresh();
    this.updateTop();
  }
  loopFrame(now) {
    requestAnimationFrame(this.loopFrame);
    if (store.exporting) return;
    try {
      if (store.playing) this.advance(now);
      if (this.dirtyUI) this.refreshUI();
      if (this.dirtyRender || !this.renderDone) {
        this.dirtyRender = false;
        this.renderDone = this.viewport.render();
      }
    } catch (e) {
      console.error(e);
      if (store.playing) this.pause();
      this.renderDone = true;
      if (this.lastError !== e.message) { this.lastError = e.message; toast(`渲染出错：${e.message}`, 'warn'); }
    }
  }

  // ---------- 播放 ----------
  togglePlay() { if (store.playing) this.pause(); else this.play(); }
  play() {
    const c = store.comp;
    if (store.time < c.workStart - 1e-6 || store.time >= c.workEnd - 1.5 / c.fps) store.setTime(c.workStart);
    store.playing = true;
    this.player.unlock();
    this.startClock();
    this.refresh();
  }
  startClock() {
    const c = store.comp;
    this.clock0 = performance.now();
    this.time0 = store.time;
    this.useAudio = false;
    if (this.audioReady && this.player.ctx) this.useAudio = this.player.play(store.time, c.workStart, c.workEnd, this.loop);
  }
  restartAudio() { if (store.playing) this.startClock(); }
  pause() {
    store.playing = false;
    this.player.stop();
    this.refresh();
  }
  advance() {
    const c = store.comp;
    const audio = this.useAudio && this.player.ctx.state === 'running';
    const elapsed = audio ? this.player.elapsed() : (performance.now() - this.clock0) / 1000;
    let t = this.time0 + elapsed;
    const len = c.workEnd - c.workStart;
    if (t >= c.workEnd) {
      if (this.loop) t = c.workStart + ((t - c.workStart) % len);
      else { store.setTime(c.workEnd - 1 / c.fps); this.pause(); return; }
    }
    // 对齐到帧，避免播放头落在帧间
    const frame = Math.floor(t * c.fps + 1e-6) / c.fps;
    store.setTime(frame, { snap: false });
  }
  step(n) { if (store.playing) this.pause(); store.setTime(store.time + n / store.comp.fps); }
  toggleMute() {
    this.player.setMuted(!this.player.muted);
    this.timeline.muteBtn.replaceChildren(icon(this.player.muted ? 'mute' : 'speaker'));
    this.timeline.muteBtn.classList.toggle('on', this.player.muted);
  }
  audioSignature() {
    const p = store.project;
    return `${store.compId}|${JSON.stringify(p.compOrder.map((id) => { const c = p.comps[id]; return [id, c.duration, c.layers.filter((l) => l.type === 'audio' || l.type === 'precomp').map((l) => [l.id, l.type, l.visible, l.inPoint, l.outPoint, l.startTime, l.audio, l.precomp?.compId, l.precomp?.timeRemapOn])]; }))}`;
  }
  scheduleAudio() {
    clearTimeout(this.audioTimer);
    this.audioTimer = setTimeout(() => this.updateAudio(), 250);
  }
  async updateAudio() {
    if (store.editing) { this.scheduleAudio(); return; }
    const key = this.audioSignature();
    if (key === this.audioKey) return;
    this.audioKey = key;
    try {
      const buf = await renderAudio(store.project, store.comp, store.scene);
      if (key !== this.audioKey) return;
      this.player.buffer = buf;
      this.audioReady = true;
      this.timeline.draw();
      this.restartAudio();
    } catch (e) {
      console.error(e);
      toast(`音频合成失败：${e.message}`, 'warn');
    }
  }

  // ---------- 工程 ----------
  async setProject(p) {
    if (store.playing) this.pause();
    const chars = new Set();
    for (const c of Object.values(p.comps)) for (const l of c.layers) if (l.text) { chars.add(String(l.text.source.value)); for (const k of l.text.source.keys || []) chars.add(String(k.v)); }
    await ensureStrokes([...chars].join(''));
    clearGeomCache();
    this.viewport.renderer.particles.clear();
    this.viewport.renderer.invalidate();
    store.setProject(p);
    store.dirty = false;
    this.audioKey = '';
    this.audioReady = false;
    this.timeline.expanded.clear();
    this.timeline.fitted = true;
    this.timeline.pxPerSec = 0;
    this.nodes.path = [];
    this.scheduleAudio();
    this.refresh();
  }
  async loadDemo(confirm = true) {
    const run = async () => {
      await ensureStrokes('器'); // 落点与运笔节奏取自笔画数据
      const p = buildDemo('器');
      await this.setProject(p);
      this.demoLayout();
    };
    if (confirm && store.dirty) { modal('载入示例', h('p', null, '当前工程有未保存的修改，载入示例会替换它。'), [{ label: '取消' }, { label: '载入示例', primary: true, action: () => { run(); } }]); return; }
    await run();
  }
  demoLayout() {
    const comp = store.comp;
    const block = comp.layers.find((l) => l.name === '锻件字块');
    if (block) { this.timeline.expanded.set(block.id, 'anim'); store.select(block.id); }
  }
  newProjectAction() {
    const run = () => this.setProject(newProject());
    if (store.dirty) modal('新建工程', h('p', null, '当前工程有未保存的修改。'), [{ label: '取消' }, { label: '放弃修改并新建', primary: true, action: () => { run(); } }]);
    else run();
  }
  saveProject() {
    const data = JSON.stringify(store.project);
    const a = h('a', { href: URL.createObjectURL(new Blob([data], { type: 'application/json' })), download: `${store.project.name || '工程'}.aef.json` });
    document.body.append(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    store.dirty = false;
    this.updateTop();
    toast('工程已保存为 JSON 文件');
  }
  openProject() {
    const input = h('input', { type: 'file', accept: '.json,application/json' });
    input.addEventListener('change', async () => {
      const f = input.files[0];
      if (!f) return;
      try { await this.loadJSON(await f.text()); toast(`已打开 ${f.name}`); }
      catch (e) { toast(`无法打开：${e.message}`, 'warn'); }
    });
    input.click();
  }
  async loadJSON(text) {
    const p = JSON.parse(text);
    if (p.format !== 'ae-flavor-editor' || !p.comps || !p.compOrder?.length) throw new Error('不是本编辑器的工程文件');
    await this.setProject(p);
  }
  saveLocal() {
    try { localStorage.setItem(STORAGE, JSON.stringify(store.project)); store.dirty = false; this.updateTop(); toast('已保存到浏览器本地存储'); }
    catch (e) { toast(`保存失败：${e.message}`, 'warn'); }
  }
  async openLocal() {
    const s = localStorage.getItem(STORAGE);
    if (!s) { toast('浏览器中还没有保存过工程'); return; }
    try { await this.loadJSON(s); toast('已打开浏览器中保存的工程'); } catch (e) { toast(e.message, 'warn'); }
  }
  undo() { const l = store.undo(); if (l) toast(`撤销：${l}`); this.refresh(); }
  redo() { const l = store.redo(); if (l) toast(`重做：${l}`); this.refresh(); }

  // ---------- 图层辅助 ----------
  renameLayer(id, name) {
    const comp = store.comp;
    const L = store.layer(id);
    if (!L || !name || L.name === name) return;
    const old = L.name;
    const esc = old.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    store.commit('重命名图层', () => {
      store.layer(id).name = name;
      // 同步表达式中的按名引用
      const walk = (o, re, rep) => {
        if (!o || typeof o !== 'object') return;
        if (isProp(o)) { if (o.expr) o.expr = o.expr.replace(re, rep); return; }
        for (const k in o) if (typeof o[k] === 'object') walk(o[k], re, rep);
      };
      for (const c of Object.values(store.project.comps)) {
        const re = c.id === comp.id
          ? new RegExp(`(thisComp\\.layer\\(\\s*["'“])${esc}(["'”]\\s*\\))`, 'g')
          : new RegExp(`(comp\\(\\s*["'“]${comp.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["'”]\\s*\\)\\.layer\\(\\s*["'“])${esc}(["'”]\\s*\\))`, 'g');
        walk(c.layers, re, `$1${name}$2`);
        walk(c.graph, re, `$1${name}$2`);
      }
    });
    this.refresh();
  }
  focusText(id) {
    store.select(id);
    this.inspector.collapsed.delete('text');
    this.inspector.refresh(true);
    requestAnimationFrame(() => {
      const ta = this.inspector.el.querySelector(`textarea[data-text="${id}"]`);
      if (ta) { ta.scrollIntoView({ block: 'center' }); ta.focus(); ta.select(); }
    });
  }
  textToShape(id) {
    A.textToShape(id, (l) => textContours(textParams(store.scene, store.comp, l, store.time)).contours);
    this.refresh();
  }
  changeChar() {
    const input = h('input', { class: 'text-input big', value: this.demoChar(), maxlength: 2 });
    modal('换个字锻造', h('div', null, h('p', null, '输入一个汉字。笔画书写顺序、金属厚块、锤击凹陷和火星会按新字形重新生成。'), input), [
      { label: '取消' },
      { label: '锻造', primary: true, action: () => { const ch = [...input.value.trim()][0]; if (!ch) return false; this.setChar(ch); return true; } },
    ]);
    input.select();
  }
  demoChar() {
    for (const c of Object.values(store.project.comps)) { const l = c.layers.find((x) => x.name.startsWith('字源')); if (l) return l.text.source.value; }
    return '器';
  }
  async setChar(ch) {
    await ensureStrokes(ch);
    if (!setDemoChar(store, ch)) { toast('当前工程不是「锻字」示例：直接编辑文字图层即可', 'warn'); return; }
    this.viewport.renderer.particles.clear();
    this.refresh();
    toast(`已换为「${ch}」`);
  }

  // ---------- 菜单 ----------
  fileMenu() {
    return [
      { label: '载入「锻字」示例', action: () => this.loadDemo(true) },
      { label: '新建空白工程', action: () => this.newProjectAction() },
      '-',
      { label: '打开工程文件…', key: 'Ctrl+O', action: () => this.openProject() },
      { label: '保存工程文件', key: 'Ctrl+S', action: () => this.saveProject() },
      '-',
      { label: '保存到浏览器', action: () => this.saveLocal() },
      { label: '打开浏览器中的工程', action: () => this.openLocal() },
    ];
  }
  editMenu() {
    return [
      { label: '撤销', key: 'Ctrl+Z', disabled: !store.undoStack.length, action: () => this.undo() },
      { label: '重做', key: 'Ctrl+Shift+Z', disabled: !store.redoStack.length, action: () => this.redo() },
      '-',
      { label: '复制图层', key: 'Ctrl+D', disabled: !store.selection.length, action: () => { A.duplicateLayers(); this.refresh(); } },
      { label: '删除图层', key: 'Delete', disabled: !store.selection.length, action: () => { A.deleteLayers(); this.refresh(); } },
      { label: '全选图层', key: 'Ctrl+A', action: () => store.select(store.comp.layers.map((l) => l.id)) },
    ];
  }
  compMenu() {
    return [
      { label: '新建合成…', key: 'Ctrl+N', action: () => this.compDialog(null) },
      { label: '合成设置…', action: () => this.compDialog(store.compId) },
      { label: '预合成所选图层', key: 'Ctrl+Shift+C', disabled: !store.selection.length, action: () => { A.precompose(); this.refresh(); } },
      { label: '引用合成为图层', sub: store.project.compOrder.filter((id) => id !== store.compId).map((id) => ({ label: store.project.comps[id].name, action: () => { A.addPrecompLayer(id); this.refresh(); } })) },
      '-',
      { label: '打开合成', sub: store.project.compOrder.map((id) => ({ label: store.project.comps[id].name, checked: id === store.compId, action: () => store.openComp(id) })) },
    ];
  }
  layerMenu() {
    const act = (fn) => () => { fn(); this.refresh(); };
    return [
      { label: '新建', sub: [
        { label: '形状', sub: [['rect', '矩形'], ['ellipse', '椭圆'], ['polygon', '多边形'], ['star', '星形']].map(([k, l]) => ({ label: l, action: act(() => A.addShape(k)) })) },
        { label: '文字', action: () => { const l = A.addText('文字'); this.focusText(l.id); } },
        { label: '纯色', action: act(() => A.addLayer('solid')) },
        { label: '空对象', action: act(() => A.addLayer('null')) },
        { label: '调整图层', action: act(() => A.addLayer('adjustment')) },
        { label: '摄像机', action: act(() => A.addCamera()) },
        { label: '平行光', action: act(() => A.addLight('directional')) },
        { label: '点光', action: act(() => A.addLight('point')) },
        { label: '三维几何', action: act(() => A.addGeo('box')) },
        { label: '粒子', action: act(() => A.addParticles()) },
        { label: '距离衰减场', action: act(() => A.addField('falloff')) },
      ] },
      '-',
      { label: '预合成', key: 'Ctrl+Shift+C', disabled: !store.selection.length, action: act(() => A.precompose()) },
      { label: '拆分图层', key: 'Ctrl+Shift+D', disabled: !store.selection.length, action: act(() => A.splitLayer()) },
      { label: '上移一层', key: 'Ctrl+]', disabled: !store.selection.length, action: act(() => A.nudgeLayerOrder(-1)) },
      { label: '下移一层', key: 'Ctrl+[', disabled: !store.selection.length, action: act(() => A.nudgeLayerOrder(1)) },
    ];
  }
  animMenu() {
    const ease = (mode) => () => { A.easeKeys(mode, animPaths); this.refresh(); };
    return [
      { label: '缓动', key: 'F9', action: ease('easy') },
      { label: '缓入', key: 'Shift+F9', action: ease('in') },
      { label: '缓出', key: 'Ctrl+Shift+F9', action: ease('out') },
      { label: '线性', action: ease('linear') },
      { label: '定格', action: ease('hold') },
      '-',
      { label: '显示带动画的属性', key: 'U', action: () => this.timeline.cycleU() },
    ];
  }
  viewMenu() {
    const v = store.view;
    const t = (key, label, k) => ({ label, key: k, checked: v[key], action: () => { v[key] = !v[key]; this.viewport.buildBar(); this.refresh(); } });
    return [
      t('overlays', '画布辅助显示', 'Ctrl+Shift+H'), t('grid', '网格与参考线'), t('wireframe', '变形网格线框'), t('safe', '安全框'),
      '-',
      { label: '时间轴', checked: this.tab === 'timeline', action: () => this.showTab('timeline') },
      { label: '曲线视图', checked: this.tab === 'graph', action: () => this.showTab('graph') },
      { label: '节点编辑器', checked: this.tab === 'nodes', action: () => this.showTab('nodes') },
    ];
  }
  layerContextMenu(x, y) {
    const L = store.primary;
    if (!L) return;
    const comp = store.comp;
    const many = store.selection.length > 1;
    const act = (fn) => () => { fn(); this.refresh(); };
    const visual = !['camera', 'light', 'null', 'field', 'audio'].includes(L.type);
    menu(x, y, [
      { header: many ? `${store.selection.length} 个图层` : L.name },
      { label: '复制图层', key: 'Ctrl+D', action: act(() => A.duplicateLayers()) },
      { label: '删除', key: 'Delete', action: act(() => A.deleteLayers()) },
      { label: '拆分', key: 'Ctrl+Shift+D', action: act(() => A.splitLayer()) },
      { label: '预合成', key: 'Ctrl+Shift+C', action: act(() => A.precompose()) },
      '-',
      { label: '父级', sub: [{ label: '无（保持画面解除）', action: act(() => A.setParent(store.selection.slice(), null)) }, ...comp.layers.filter((p) => !store.selection.includes(p.id) && p.type !== 'audio').map((p) => ({ label: p.name, checked: L.parent === p.id, action: act(() => A.setParent(store.selection.slice(), p.id)) }))] },
      visual && { label: '混合模式', sub: BLEND_MODES.map(([k, l]) => ({ label: l, checked: L.blend === k, action: act(() => store.commit('混合模式', () => { for (const x2 of store.selectedLayers()) x2.blend = k; })) })) },
      visual && { label: '轨道遮罩', sub: [{ label: '无', checked: !L.matte, action: act(() => store.commit('移除遮罩', () => { store.layer(L.id).matte = null; })) }, ...comp.layers.filter((m) => m.id !== L.id && !['camera', 'light', 'audio', 'null', 'field'].includes(m.type)).map((m) => ({ label: m.name, checked: L.matte?.layer === m.id, sub: MATTE_MODES.map(([k, l]) => ({ label: l, checked: L.matte?.layer === m.id && L.matte.mode === k, action: act(() => store.commit('设置轨道遮罩', () => { store.layer(L.id).matte = { layer: m.id, mode: k }; store.layer(m.id).visible = false; })) })) }))] },
      !['camera', 'light', 'audio'].includes(L.type) && { label: '添加效果', sub: Object.entries(EFFECTS).map(([k, d]) => ({ label: d.name, action: act(() => A.addEffect(k)) })) },
      visual && L.type !== 'particles' && { label: '添加蒙版', sub: [{ label: '矩形', action: act(() => A.addMaskShape(L.id, 'rect')) }, { label: '椭圆', action: act(() => A.addMaskShape(L.id, 'ellipse')) }] },
      L.type === 'precomp' && '-',
      L.type === 'precomp' && { label: '打开合成', action: () => store.openComp(L.precomp.compId) },
      L.type === 'precomp' && { label: '启用时间重映射', checked: L.precomp.timeRemapOn, action: act(() => A.toggleTimeRemap(L.id)) },
      L.type === 'precomp' && { label: '时间反向', action: act(() => A.reverseTime(L.id)) },
      L.type === 'precomp' && { label: '冻结当前帧', action: act(() => A.freezeFrame(L.id)) },
      L.type === 'text' && { label: '转为形状图层（可变形、挤出）', action: () => this.textToShape(L.id) },
      ['shape', 'text', 'solid'].includes(L.type) && { label: '生成三维实体（挤出）', action: act(() => A.addGeo()) },
    ]);
  }
  compDialog(id) { compDialog(this, id); }
  showShortcuts() {
    modal('快捷键一览', h('div', { class: 'keys-grid' }, SHORTCUTS.map(([title, list]) => h('section', null, h('h4', null, title), h('dl', null, list.map(([k, d]) => [h('dt', null, k), h('dd', null, d)]))))), [{ label: '关闭', primary: true }]);
  }
  showAbout() {
    modal('关于', h('div', null,
      h('p', null, '锻帧：浏览器里的动效设计编辑器。时间轴、曲线、表达式、节点、变形、三维、粒子与合成全部在本地计算。'),
      h('p', null, '字体：思源黑体 / 思源宋体（SIL OFL 1.1）。笔画数据：Make Me a Hanzi（Arphic Public License）。三角化：earcut（ISC）。多边形布尔与偏移：Clipper（BSL-1.0）。许可证文本随工程附带。'),
    ), [{ label: '关闭', primary: true }]);
  }
}

const app = new App();
app.start().catch((e) => { console.error(e); });
export default app;
