// UI 外壳：菜单、命令、项目面板、工具栏、传输控件、状态栏
import { el, clear, $, showDialog, confirmDialog, promptDialog } from './dom.js';
import { createComp, createLayer, createProject, LAYER_TYPES, BLEND_MODES, EFFECT_TYPES, createEffect, createMask, createShapeGroup, createPathItem, createFillItem, createStrokeItem, getProp, listAnimatableProps } from '../core/model.js';
import { rectPath, ellipsePath } from '../geom/path.js';
import { createField } from '../sim/fields.js';
import { createEmitter } from '../sim/particles.js';
import { setKeyAt, sortKeys, evalKeys } from '../core/props.js';
import { evalProp, evalWorldM2, evalWorldM4 } from '../core/eval.js';
import { deepClone, uid, formatTime, hexToRgba, m2compose, m2mul, m2invert, m2decompose } from '../core/util.js';
import { clearGeometryCache } from '../geom/service.js';
import { clearGraphCache } from '../nodes/graph.js';
import { invalidateParticleSims } from '../sim/particles.js';
import { clearTextCaches } from '../text/text.js';

export class App {
  constructor(store, renderer) {
    this.store = store;
    this.renderer = renderer;
    this.canvasView = null;
    this.timeline = null;
    this.curveEditor = null;
    this.nodeEditor = null;
    this.propsPanel = null;
    this.audio = null;
    this.tool = 'select';
    this.dirty = true;
    this.statusHint = '就绪';
    this.bottomTab = 'timeline';
    this.showGrid = true;
    this.showPath = true;
    this.showGizmo = true;
  }

  get comp() { return this.store.activeComp; }
  selectedLayers() {
    const comp = this.comp;
    if (!comp) return [];
    return this.store.selection.layers.map(id => comp.layers.find(l => l.id === id)).filter(Boolean);
  }
  selectedLayer() { const l = this.selectedLayers(); return l.length === 1 ? l[0] : null; }

  markDirty() { this.dirty = true; }
  setStatus(msg) { this.statusHint = msg; const e = document.getElementById('status-hint'); if (e) e.textContent = msg; }

  invalidateCaches() {
    clearGeometryCache();
    clearGraphCache();
    invalidateParticleSims();
    clearTextCaches();
  }

  // ============ 命令 ============
  commands = {
    'undo': () => { if (this.store.undo()) { this.invalidateCaches(); this.refreshAll(); this.setStatus('撤销'); } },
    'redo': () => { if (this.store.redo()) { this.invalidateCaches(); this.refreshAll(); this.setStatus('重做'); } },
    'new-comp': () => this.newCompDialog(),
    'comp-settings': () => this.compSettingsDialog(),
    'save-project': () => this.saveProject(),
    'open-project': () => this.openProject(),
    'new-project': async () => {
      if (await confirmDialog('新建工程', '当前工程未保存的内容将丢失，确定新建空工程？')) {
        const p = createProject('未命名工程');
        const c = createComp('合成 1', 1920, 1080, 30, 10);
        p.comps.push(c); p.activeComp = c.id;
        this.store.project = p;
        this.store.time = 0;
        this.store.setSelection({ layers: [] });
        this.store.touch();
        this.invalidateCaches();
        this.refreshAll();
      }
    },
    'precompose': () => this.precompose(),
    'duplicate-layer': () => this.duplicateLayers(),
    'delete-layer': () => this.deleteLayers(),
    'layer-forward': () => this.reorderLayers(1),
    'layer-backward': () => this.reorderLayers(-1),
    'copy': () => this.copySelection(),
    'paste': () => this.pasteSelection(),
    'select-all': () => {
      if (!this.comp) return;
      this.store.setSelection({ layers: this.comp.layers.map(l => l.id), keys: [], props: [] });
    },
    'zoom-fit': () => this.canvasView && this.canvasView.zoomFit(),
    'zoom-100': () => this.canvasView && this.canvasView.setZoom(1),
    'zoom-in': () => this.canvasView && this.canvasView.setZoom(this.canvasView.view.zoom * 1.25),
    'zoom-out': () => this.canvasView && this.canvasView.setZoom(this.canvasView.view.zoom / 1.25),
    'shortcuts': () => this.showShortcuts(),
    'about': () => showDialog({ title: '关于', body: `<div style="line-height:2">锻字 · AE风味动效设计编辑器<br><span style="color:#9aa0ae">合成与图层为骨架的浏览器动效编辑器<br>WebGL2 渲染 · 关键帧 / 曲线 / 表达式 / 程序节点 / 场变形 / 粒子 / 三维实体 / 音色合成<br>内置 15 秒示例动画《锻字》</span></div>`, buttons: [{ label: '关闭', primary: true }] }),
    'export-frame': () => this.exportFramePNG(),
  };

  runCommand(name) {
    const fn = this.commands[name];
    if (fn) { try { fn(); } catch (e) { console.error(e); this.setStatus('命令失败: ' + e.message); } }
  }

  // ---- 图层命令 ----
  addLayer(type) {
    const comp = this.comp;
    if (!comp) return;
    this.store.mutate('新建图层', () => {
      const layer = createLayer(type, '', comp);
      layer.inPoint = Math.max(0, this.store.time);
      layer.outPoint = comp.duration;
      // 新图层置于选中图层之上，否则置顶
      const sel = this.selectedLayer();
      let idx = 0;
      if (sel) idx = comp.layers.indexOf(sel);
      comp.layers.splice(idx, 0, layer);
      this.store.setSelection({ layers: [layer.id], keys: [], props: [] });
      if (type === 'text') {
        setTimeout(() => {
          const ta = document.querySelector('#props-body textarea[data-prop="text.content"]');
          if (ta) { ta.focus(); ta.select(); }
        }, 60);
      }
    });
    this.invalidateCaches();
    this.refreshAll();
    this.setStatus('新建' + LAYER_TYPES[type].label);
  }

  duplicateLayers() {
    const comp = this.comp;
    const sels = this.selectedLayers();
    if (!sels.length) return;
    this.store.mutate('复制图层', () => {
      const newIds = [];
      for (const l of sels) {
        const copy = deepClone(l);
        copy.id = uid('layer');
        copy.name = l.name + ' 副本';
        // 重新生成内部 id，避免共享引用
        const regenerate = (obj) => {
          if (!obj || typeof obj !== 'object') return;
          if (obj.id && typeof obj.id === 'string') obj.id = uid('x');
          for (const v of Object.values(obj)) if (v && typeof v === 'object') regenerate(v);
        };
        regenerate(copy);
        copy.id = uid('layer');
        const idx = comp.layers.indexOf(l);
        comp.layers.splice(idx, 0, copy);
        newIds.push(copy.id);
      }
      this.store.setSelection({ layers: newIds, keys: [], props: [] });
    });
    this.invalidateCaches();
    this.refreshAll();
  }

  deleteLayers() {
    const comp = this.comp;
    const sels = this.selectedLayers();
    if (!sels.length) return;
    this.store.mutate('删除图层', () => {
      const ids = new Set(sels.map(l => l.id));
      comp.layers = comp.layers.filter(l => !ids.has(l.id));
      // 清理父级引用
      for (const l of comp.layers) if (l.parent && ids.has(l.parent)) l.parent = null;
      this.store.setSelection({ layers: [], keys: [], props: [] });
    });
    this.invalidateCaches();
    this.refreshAll();
  }

  reorderLayers(dir) {
    const comp = this.comp;
    const sels = this.selectedLayers();
    if (!sels.length) return;
    this.store.mutate('调整图层顺序', () => {
      for (const l of sels) {
        const i = comp.layers.indexOf(l);
        const j = i - dir;
        if (j < 0 || j >= comp.layers.length) continue;
        comp.layers.splice(i, 1);
        comp.layers.splice(j, 0, l);
      }
    });
    this.refreshAll();
  }

  setParent(parentId) {
    const comp = this.comp;
    const sels = this.selectedLayers();
    if (!sels.length) return;
    this.store.mutate(parentId ? '设置父级' : '解除父级', () => {
      for (const l of sels) {
        if (l.id === parentId) continue;
        if (parentId) {
          const parent = comp.layers.find(x => x.id === parentId);
          if (!parent) continue;
          // 保持当前画面：childLocal = inv(parentWorld) * childWorld
          const t = this.store.time;
          const pw = evalWorldM2(this.store.evalCtx, comp, parent, t);
          const cw = evalWorldM2(this.store.evalCtx, comp, l, t);
          const local = m2mul(m2invert(pw), cw);
          const dec = m2decompose(local);
          const anchor = evalProp(this.store.evalCtx, comp, l, 'transform.anchor', t) || [0, 0];
          // 分解是基于 anchor=0 的；平移补偿 anchor
          l.transform.position.value = [dec.position[0] + anchor[0], dec.position[1] + anchor[1]];
          l.transform.rotation.value = dec.rotation;
          l.transform.scale.value = dec.scale;
          l.parent = parentId;
        } else {
          // 解除父级：保留世界变换
          const t = this.store.time;
          const w = evalWorldM2(this.store.evalCtx, comp, l, t);
          const dec = m2decompose(w);
          const anchor = evalProp(this.store.evalCtx, comp, l, 'transform.anchor', t) || [0, 0];
          l.transform.position.value = [dec.position[0] + anchor[0], dec.position[1] + anchor[1]];
          l.transform.rotation.value = dec.rotation;
          l.transform.scale.value = dec.scale;
          l.parent = null;
        }
      }
    });
    this.invalidateCaches();
    this.refreshAll();
  }

  precompose() {
    const comp = this.comp;
    const sels = this.selectedLayers();
    if (!sels.length) { this.setStatus('请先选择要预合成的图层'); return; }
    this.store.mutate('预合成', () => {
      const name = sels.length === 1 ? sels[0].name : '预合成 ' + (this.store.project.comps.length + 1);
      const sub = createComp(name, comp.width, comp.height, comp.fps, comp.duration);
      sub.bg = comp.bg;
      sub.transparentBg = true;
      sub.motionBlur = deepClone(comp.motionBlur);
      sub.workStart = comp.workStart; sub.workEnd = comp.workEnd;
      // 计算选中图层的包围时间范围
      let minIn = Infinity, maxOut = -Infinity;
      for (const l of sels) { minIn = Math.min(minIn, l.inPoint); maxOut = Math.max(maxOut, l.outPoint); }
      if (!isFinite(minIn)) { minIn = 0; maxOut = comp.duration; }
      sub.duration = Math.max(0.1, maxOut - minIn);
      sub.workStart = 0; sub.workEnd = sub.duration;
      // 平移图层时间（入出点 + 所有关键帧）
      const shiftLayerTimes = (layer, dt) => {
        layer.inPoint -= dt;
        layer.outPoint -= dt;
        const walk = (obj) => {
          if (!obj || typeof obj !== 'object') return;
          if (obj.type && Array.isArray(obj.keys)) {
            for (const k of obj.keys) k.time -= dt;
            sortKeys(obj);
          }
          for (const v of Object.values(obj)) if (v && typeof v === 'object') walk(v);
        };
        walk(layer);
      };
      // 图层移入子合成（保持原相对顺序：索引小=顶层，时间平移）
      const moved = [];
      for (const l of sels) {
        const idx = comp.layers.indexOf(l);
        comp.layers.splice(idx, 1);
        shiftLayerTimes(l, minIn);
        moved.push({ layer: l, idx });
      }
      moved.sort((a, b) => a.idx - b.idx);
      sub.layers = moved.map(m => m.layer);
      // 仅当所选图层本身含三维内容时，复制摄像机与灯光以保持画面一致
      const srcHas3D = moved.some(m => m.layer.is3D);
      if (srcHas3D) {
        for (const l of comp.layers) {
          if (l.type === 'camera' || l.type === 'light') {
            const copy = deepClone(l);
            const regenerate = (obj) => {
              if (!obj || typeof obj !== 'object') return;
              if (obj.id && typeof obj.id === 'string') obj.id = uid('x');
              for (const v of Object.values(obj)) if (v && typeof v === 'object') regenerate(v);
            };
            regenerate(copy);
            copy.id = uid('layer');
            shiftLayerTimes(copy, minIn);
            sub.layers.push(copy);
          }
        }
      }
      this.store.project.comps.push(sub);
      // 原位置插入预合成图层
      const pl = createLayer('precomp', name, comp);
      pl.refComp = sub.id;
      pl.inPoint = minIn;
      pl.outPoint = maxOut;
      pl.startOffset = 0;
      // 保持屏幕空间与混合模式，尽量一致
      if (sels.every(l => l.screenSpace)) pl.screenSpace = true;
      if (sels.every(l => l.blend === sels[0].blend)) pl.blend = sels[0].blend;
      if (sels.every(l => l.is3D)) pl.is3D = true;
      // 运动模糊开关：所选图层全关则预合成层也关，避免引入额外模糊
      pl.motionBlur = sels.some(l => l.motionBlur);
      const firstIdx = Math.min(...sels.map(l => comp.layers.indexOf(l) + 1));
      comp.layers.splice(Math.min(firstIdx, comp.layers.length), 0, pl);
      this.store.setSelection({ layers: [pl.id], keys: [], props: [] });
    });
    this.invalidateCaches();
    this.refreshAll();
    this.setStatus('已原位预合成');
  }

  copySelection() {
    const comp = this.comp;
    const sel = this.store.selection;
    if (sel.keys && sel.keys.length) {
      // 复制关键帧
      const keys = [];
      for (const kref of sel.keys) {
        const layer = comp.layers.find(l => l.id === kref.layerId);
        if (!layer) continue;
        const prop = getProp(layer, kref.propPath);
        if (!prop) continue;
        const k = prop.keys.find(k => k.id === kref.keyId);
        if (k) keys.push({ propPath: kref.propPath, layerName: layer.name, key: deepClone(k) });
      }
      this.store.clipboard = { type: 'keys', keys };
      this.setStatus('已复制 ' + keys.length + ' 个关键帧');
    } else {
      const layers = this.selectedLayers().map(l => deepClone(l));
      this.store.clipboard = { type: 'layers', layers };
      this.setStatus('已复制 ' + layers.length + ' 个图层');
    }
  }

  pasteSelection() {
    const comp = this.comp;
    const cb = this.store.clipboard;
    if (!cb) return;
    if (cb.type === 'layers') {
      this.store.mutate('粘贴图层', () => {
        const newIds = [];
        for (const l of cb.layers) {
          const copy = deepClone(l);
          const regenerate = (obj) => {
            if (!obj || typeof obj !== 'object') return;
            if (obj.id && typeof obj.id === 'string') obj.id = uid('x');
            for (const v of Object.values(obj)) if (v && typeof v === 'object') regenerate(v);
          };
          regenerate(copy);
          copy.id = uid('layer');
          copy.name = l.name;
          comp.layers.unshift(copy);
          newIds.push(copy.id);
        }
        this.store.setSelection({ layers: newIds, keys: [], props: [] });
      });
      this.invalidateCaches();
      this.refreshAll();
    } else if (cb.type === 'keys') {
      this.store.mutate('粘贴关键帧', () => {
        const t = this.store.time;
        // 找到最早关键帧时间，平移粘贴
        let minT = Infinity;
        for (const k of cb.keys) minT = Math.min(minT, k.key.time);
        const dt = isFinite(minT) ? t - minT : 0;
        const target = this.selectedLayer() || this.comp.layers[0];
        if (!target) return;
        for (const k of cb.keys) {
          const prop = getProp(target, k.propPath);
          if (!prop) continue;
          const nk = deepClone(k.key);
          nk.id = uid('key');
          nk.time += dt;
          prop.keys.push(nk);
          prop.animated = true;
          sortKeys(prop);
        }
      });
      this.invalidateCaches();
      this.refreshAll();
      this.setStatus('已粘贴关键帧');
    }
  }

  // ---- 合成命令 ----
  async newCompDialog() {
    const body = el('div', {},
      el('div', { class: 'modal-row' }, el('label', {}, '名称'), el('input', { id: 'dlg-name', type: 'text', value: '合成 ' + (this.store.project.comps.length + 1) })),
      el('div', { class: 'modal-row' }, el('label', {}, '宽度'), el('input', { id: 'dlg-w', type: 'number', value: 1920 })),
      el('div', { class: 'modal-row' }, el('label', {}, '高度'), el('input', { id: 'dlg-h', type: 'number', value: 1080 })),
      el('div', { class: 'modal-row' }, el('label', {}, '帧率'), el('input', { id: 'dlg-fps', type: 'number', value: 30 })),
      el('div', { class: 'modal-row' }, el('label', {}, '时长(秒)'), el('input', { id: 'dlg-dur', type: 'number', value: 10 })),
    );
    const ok = await showDialog({ title: '新建合成', body, buttons: [{ label: '取消', value: false }, { label: '创建', primary: true, value: true }] });
    if (!ok) return;
    const name = document.getElementById('dlg-name').value || '合成';
    const w = parseInt(document.getElementById('dlg-w').value) || 1920;
    const h = parseInt(document.getElementById('dlg-h').value) || 1080;
    const fps = parseFloat(document.getElementById('dlg-fps').value) || 30;
    const dur = parseFloat(document.getElementById('dlg-dur').value) || 10;
    this.store.mutate('新建合成', () => {
      const c = createComp(name, w, h, fps, dur);
      this.store.project.comps.push(c);
      this.store.project.activeComp = c.id;
      this.store.time = 0;
      this.store.setSelection({ layers: [], keys: [], props: [] });
    });
    this.invalidateCaches();
    this.refreshAll();
  }

  async compSettingsDialog() {
    const comp = this.comp;
    if (!comp) return;
    const body = el('div', {},
      el('div', { class: 'modal-row' }, el('label', {}, '名称'), el('input', { id: 'dlg-name', type: 'text', value: comp.name })),
      el('div', { class: 'modal-row' }, el('label', {}, '宽度'), el('input', { id: 'dlg-w', type: 'number', value: comp.width })),
      el('div', { class: 'modal-row' }, el('label', {}, '高度'), el('input', { id: 'dlg-h', type: 'number', value: comp.height })),
      el('div', { class: 'modal-row' }, el('label', {}, '帧率'), el('input', { id: 'dlg-fps', type: 'number', value: comp.fps })),
      el('div', { class: 'modal-row' }, el('label', {}, '时长(秒)'), el('input', { id: 'dlg-dur', type: 'number', value: comp.duration })),
      el('div', { class: 'modal-row' }, el('label', {}, '背景色'), el('input', { id: 'dlg-bg', type: 'color', value: comp.bg })),
      el('div', { class: 'modal-row' }, el('label', {}, '运动模糊'), el('input', { id: 'dlg-mb', type: 'checkbox', checked: comp.motionBlur.on ? 'checked' : null })),
      el('div', { class: 'modal-row' }, el('label', {}, '快门角度'), el('input', { id: 'dlg-shutter', type: 'number', value: comp.motionBlur.shutterAngle })),
    );
    const ok = await showDialog({ title: '合成设置', body, buttons: [{ label: '取消', value: false }, { label: '应用', primary: true, value: true }] });
    if (!ok) return;
    this.store.mutate('合成设置', () => {
      comp.name = document.getElementById('dlg-name').value || comp.name;
      comp.width = parseInt(document.getElementById('dlg-w').value) || comp.width;
      comp.height = parseInt(document.getElementById('dlg-h').value) || comp.height;
      comp.fps = parseFloat(document.getElementById('dlg-fps').value) || comp.fps;
      comp.duration = parseFloat(document.getElementById('dlg-dur').value) || comp.duration;
      comp.bg = document.getElementById('dlg-bg').value;
      comp.motionBlur.on = document.getElementById('dlg-mb').checked;
      comp.motionBlur.shutterAngle = parseFloat(document.getElementById('dlg-shutter').value) || 180;
      comp.workEnd = Math.min(comp.workEnd, comp.duration);
    });
    this.invalidateCaches();
    this.refreshAll();
  }

  saveProject() {
    const data = this.store.serialize();
    const blob = new Blob([data], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = (this.store.project.name || 'project') + '.aeproj.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    this.setStatus('工程已保存');
  }

  openProject() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,.aeproj.json,application/json';
    input.onchange = () => {
      const f = input.files[0];
      if (!f) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          this.store.loadFromJSON(reader.result);
          this.invalidateCaches();
          this.refreshAll();
          this.setStatus('已打开工程: ' + this.store.project.name);
        } catch (e) {
          showDialog({ title: '打开失败', body: String(e.message || e), buttons: [{ label: '关闭', primary: true }] });
        }
      };
      reader.readAsText(f);
    };
    input.click();
  }

  exportFramePNG() {
    const canvas = document.getElementById('glcanvas');
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = 'frame_' + this.store.time.toFixed(2) + '.png';
    a.click();
  }

  showShortcuts() {
    const rows = [
      ['空格', '播放 / 暂停'], ['F9', '选中关键帧缓入缓出'], ['Shift+F9', '缓出'],
      ['Ctrl+Shift+C', '所选图层原位预合成'], ['Ctrl+Z', '撤销'], ['Ctrl+Shift+Z / Ctrl+Y', '重做'],
      ['Ctrl+C / Ctrl+V', '复制 / 粘贴（图层或关键帧）'], ['Ctrl+D', '复制图层'], ['Delete', '删除所选'],
      ['Ctrl+A', '全选图层'], ['Home / End', '跳到工作区起点 / 终点'],
      ['← / →', '上一帧 / 下一帧'], ['Shift+← / →', '前后 10 帧'],
      ['J / K / L', '后退 / 停止 / 前进播放'], ['Ctrl+← / →', '上一个 / 下一个关键帧'],
      ['V / H / Z', '选择 / 抓手 / 缩放工具'], ['P / R / O / T', '钢笔 / 矩形 / 椭圆 / 文字工具'],
      ['Enter', '完成路径绘制'], ['Esc', '取消当前操作'],
      ['小键盘 +/-', '时间轴缩放'], ['滚轮', '画布缩放（Ctrl）或时间轴缩放'],
    ];
    const table = el('table', { class: 'kbd-table' });
    for (const [k, v] of rows) {
      table.appendChild(el('tr', {}, el('td', {}, el('kbd', {}, k)), el('td', {}, v)));
    }
    showDialog({ title: '键盘快捷键', body: table, buttons: [{ label: '关闭', primary: true }], width: 520 });
  }

  // ============ 界面构建 ============
  buildUI() {
    this.buildMenubar();
    this.buildProjectPanel();
    this.buildToolbar();
    this.buildCompTabs();
    this.buildTransport();
    this.buildBottomTabs();
    this.buildViewBar();
    this.refreshAll();
  }

  buildMenubar() {
    const menus = {
      file: [
        { label: '新建工程', cmd: 'new-project' },
        { label: '打开工程…', cmd: 'open-project' },
        { label: '保存工程', cmd: 'save-project', shortcut: 'Ctrl+S' },
        { sep: true },
        { label: '导出当前帧 PNG', cmd: 'export-frame' },
      ],
      edit: [
        { label: '撤销', cmd: 'undo', shortcut: 'Ctrl+Z' },
        { label: '重做', cmd: 'redo', shortcut: 'Ctrl+Shift+Z' },
        { sep: true },
        { label: '复制', cmd: 'copy', shortcut: 'Ctrl+C' },
        { label: '粘贴', cmd: 'paste', shortcut: 'Ctrl+V' },
        { label: '删除', cmd: 'delete-layer', shortcut: 'Del' },
        { label: '全选', cmd: 'select-all', shortcut: 'Ctrl+A' },
      ],
      comp: [
        { label: '新建合成…', cmd: 'new-comp' },
        { label: '合成设置…', cmd: 'comp-settings' },
        { sep: true },
        { label: '所选图层原位预合成', cmd: 'precompose', shortcut: 'Ctrl+Shift+C' },
      ],
      layer: [
        { label: '新建形状图层', cmd: () => this.addLayer('shape') },
        { label: '新建文字图层', cmd: () => this.addLayer('text') },
        { label: '新建空对象', cmd: () => this.addLayer('null') },
        { label: '新建调整图层', cmd: () => this.addLayer('adjustment') },
        { label: '新建摄像机', cmd: () => this.addLayer('camera') },
        { label: '新建灯光', cmd: () => this.addLayer('light') },
        { label: '新建三维实体', cmd: () => this.addLayer('solid3d') },
        { label: '新建粒子图层', cmd: () => this.addLayer('particle') },
        { label: '新建音色图层', cmd: () => this.addLayer('audio') },
        { label: '新建节点图层', cmd: () => this.addLayer('node') },
        { sep: true },
        { label: '复制图层', cmd: 'duplicate-layer', shortcut: 'Ctrl+D' },
        { label: '删除图层', cmd: 'delete-layer' },
        { sep: true },
        {
          label: '父级', sub: [
            ...this.comp ? this.comp.layers.filter(l => !this.store.selection.layers.includes(l.id)).map(l => ({ label: l.name, cmd: () => this.setParent(l.id) })) : [],
            { sep: true },
            { label: '解除父级', cmd: () => this.setParent(null) },
          ]
        },
        {
          label: '混合模式', sub: BLEND_MODES.map(([v, label]) => ({
            label, cmd: () => {
              const sels = this.selectedLayers();
              if (!sels.length) return;
              this.store.mutate('混合模式', () => sels.forEach(l => l.blend = v));
              this.refreshAll();
            }
          }))
        },
        { label: '上移一层', cmd: 'layer-forward' },
        { label: '下移一层', cmd: 'layer-backward' },
      ],
      effect: [
        ...Object.entries(EFFECT_TYPES).map(([type, def]) => ({
          label: '添加' + def.label,
          cmd: () => {
            const sels = this.selectedLayers();
            if (!sels.length) { this.setStatus('请先选择图层'); return; }
            this.store.mutate('添加效果', () => sels.forEach(l => l.effects.push(createEffect(type))));
            this.refreshAll();
          }
        })),
      ],
      view: [
        { label: '适配画布', cmd: 'zoom-fit' },
        { label: '实际像素 100%', cmd: 'zoom-100' },
        { label: '放大', cmd: 'zoom-in' },
        { label: '缩小', cmd: 'zoom-out' },
        { sep: true },
        { label: '显示网格', cmd: () => { this.showGrid = !this.showGrid; this.markDirty(); }, checked: () => this.showGrid },
        { label: '显示运动路径', cmd: () => { this.showPath = !this.showPath; this.markDirty(); }, checked: () => this.showPath },
        { label: '显示辅助元素', cmd: () => { this.showGizmo = !this.showGizmo; this.markDirty(); }, checked: () => this.showGizmo },
      ],
      help: [
        { label: '键盘快捷键', cmd: 'shortcuts' },
        { label: '关于', cmd: 'about' },
      ],
    };
    this.menus = menus;
    const dropdown = document.getElementById('menu-dropdown');
    document.querySelectorAll('.menu-item').forEach(item => {
      item.addEventListener('click', (e) => {
        e.stopPropagation();
        const key = item.dataset.menu;
        this.openMenu(item, menus[key]);
      });
    });
    document.addEventListener('click', () => this.closeMenu());
  }

  openMenu(anchor, items) {
    const dropdown = document.getElementById('menu-dropdown');
    clear(dropdown);
    const rect = anchor.getBoundingClientRect();
    dropdown.style.left = rect.left + 'px';
    dropdown.style.top = rect.bottom + 'px';
    const buildRows = (list, container) => {
      for (const item of list) {
        if (item.sep) { container.appendChild(el('div', { class: 'menu-sep' })); continue; }
        if (item.sub) {
          const sub = el('div', { class: 'menu-sub' },
            el('div', { class: 'menu-row' }, item.label),
            el('div', { class: 'submenu' }));
          buildRows(item.sub, sub.querySelector('.submenu'));
          container.appendChild(sub);
          continue;
        }
        const row = el('div', { class: 'menu-row' + (item.cmd ? '' : ' disabled') },
          el('span', {}, item.checked && item.checked() ? '✓ ' : ''),
          el('span', {}, item.label),
          item.shortcut ? el('span', { class: 'shortcut' }, item.shortcut) : null);
        row.addEventListener('click', (e) => {
          e.stopPropagation();
          this.closeMenu();
          if (typeof item.cmd === 'string') this.runCommand(item.cmd);
          else if (item.cmd) item.cmd();
        });
        container.appendChild(row);
      }
    };
    buildRows(items, dropdown);
    dropdown.classList.add('open');
    document.querySelectorAll('.menu-item').forEach(i => i.classList.remove('open'));
    anchor.classList.add('open');
  }

  closeMenu() {
    document.getElementById('menu-dropdown').classList.remove('open');
    document.querySelectorAll('.menu-item').forEach(i => i.classList.remove('open'));
  }

  buildProjectPanel() {
    document.getElementById('btn-new-comp').addEventListener('click', () => this.runCommand('new-comp'));
    this.refreshProjectPanel();
  }

  refreshProjectPanel() {
    const list = document.getElementById('project-list');
    clear(list);
    for (const c of this.store.project.comps) {
      const item = el('div', { class: 'proj-item' + (c.id === this.store.project.activeComp ? ' active' : '') },
        el('span', { class: 'ic' }, '▣'),
        el('span', {}, c.name),
        el('span', { class: 'sub' }, `${c.width}×${c.height}`));
      item.addEventListener('click', () => {
        this.store.project.activeComp = c.id;
        this.store.time = 0;
        this.store.setSelection({ layers: [], keys: [], props: [] });
        this.store.touch();
        this.invalidateCaches();
        this.refreshAll();
      });
      list.appendChild(item);
    }
    const nameEl = document.getElementById('project-name');
    if (nameEl) nameEl.textContent = this.store.project.name;
  }

  buildToolbar() {
    const tools = [
      ['select', '选', '选择 (V)'], ['hand', '手', '抓手 (H)'], ['zoom', '放', '缩放 (Z)'],
      ['pen', '笔', '钢笔 (P)'], ['rect', '矩', '矩形 (R)'], ['ellipse', '椭', '椭圆 (O)'],
      ['text', 'T', '文字 (T)'], ['pin', '钉', '图钉'], ['field', '场', '空间场'],
    ];
    const bar = document.getElementById('toolbar');
    clear(bar);
    for (const [id, icon, tip] of tools) {
      const btn = el('div', { class: 'tool-btn' + (this.tool === id ? ' active' : ''), 'data-tool': id },
        el('span', {}, icon), el('span', { class: 'tip' }, tip));
      btn.addEventListener('click', () => this.setTool(id));
      bar.appendChild(btn);
    }
  }

  setTool(id) {
    this.tool = id;
    document.querySelectorAll('.tool-btn').forEach(b => b.classList.toggle('active', b.dataset.tool === id));
    if (this.canvasView) this.canvasView.onToolChange(id);
    this.setStatus('工具: ' + id);
  }

  buildCompTabs() {
    this.refreshCompTabs();
  }

  refreshCompTabs() {
    const bar = document.getElementById('comp-tabs');
    clear(bar);
    for (const c of this.store.project.comps) {
      const tab = el('div', { class: 'comp-tab' + (c.id === this.store.project.activeComp ? ' active' : '') }, c.name);
      tab.addEventListener('click', () => {
        this.store.project.activeComp = c.id;
        this.store.time = 0;
        this.store.setSelection({ layers: [], keys: [], props: [] });
        this.store.touch();
        this.invalidateCaches();
        this.refreshAll();
      });
      bar.appendChild(tab);
    }
  }

  buildTransport() {
    const bar = document.getElementById('transport');
    clear(bar);
    const mk = (label, title, fn, id) => {
      const b = el('button', { title, id: id || '' }, label);
      b.addEventListener('click', fn);
      return b;
    };
    bar.appendChild(mk('|<', '到起点 (Home)', () => this.store.setTime(this.comp ? this.comp.workStart : 0)));
    bar.appendChild(mk('<◆', '上一个关键帧', () => this.jumpKey(-1)));
    bar.appendChild(mk('<', '上一帧 (←)', () => this.stepFrame(-1)));
    this.playBtn = mk('▶', '播放 / 暂停 (空格)', () => this.togglePlay(), 'btn-play');
    bar.appendChild(this.playBtn);
    bar.appendChild(mk('>', '下一帧 (→)', () => this.stepFrame(1)));
    bar.appendChild(mk('◆>', '下一个关键帧', () => this.jumpKey(1)));
    bar.appendChild(mk('>|', '到终点 (End)', () => this.store.setTime(this.comp ? this.comp.workEnd : 0)));
    this.loopBtn = mk('循', '循环工作区', () => {
      if (!this.comp) return;
      this.comp.loop = !this.comp.loop;
      this.store.touch();
      this.refreshTransport();
    }, 'btn-loop');
    bar.appendChild(this.loopBtn);
    this.timecodeEl = el('span', { class: 'timecode' }, '0:00:00');
    bar.appendChild(this.timecodeEl);
    this.refreshTransport();
  }

  refreshTransport() {
    if (this.playBtn) this.playBtn.textContent = this.store.playing ? 'Ⅱ' : '▶';
    if (this.loopBtn) this.loopBtn.classList.toggle('active', !!(this.comp && this.comp.loop));
    this.updateTimeDisplay();
  }

  updateTimeDisplay() {
    const comp = this.comp;
    if (!comp) return;
    const txt = formatTime(this.store.time, comp.fps);
    if (this.timecodeEl) this.timecodeEl.textContent = txt;
    const td = document.getElementById('time-display');
    if (td) td.textContent = txt;
  }

  togglePlay() {
    if (!this.comp) return;
    this.store.playing = !this.store.playing;
    if (this.store.playing) {
      if (this.store.time >= this.comp.workEnd - 1e-6) this.store.setTime(this.comp.workStart);
      if (this.audio) this.audio.play(this.store, this.store.time);
    } else if (this.audio) this.audio.stop();
    this.refreshTransport();
  }

  stepFrame(dir) {
    const comp = this.comp;
    if (!comp) return;
    this.store.playing = false;
    if (this.audio) this.audio.stop();
    this.store.setTime(this.store.time + dir / comp.fps);
    this.refreshTransport();
  }

  jumpKey(dir) {
    const comp = this.comp;
    if (!comp) return;
    const layer = this.selectedLayer() || comp.layers[0];
    if (!layer) return;
    const props = listAnimatableProps(layer).filter(p => p.prop.animated && p.prop.keys.length);
    let best = null;
    for (const { prop } of props) {
      for (const k of prop.keys) {
        if (dir > 0 && k.time > this.store.time + 1e-4) { if (best === null || k.time < best) best = k.time; }
        if (dir < 0 && k.time < this.store.time - 1e-4) { if (best === null || k.time > best) best = k.time; }
      }
    }
    if (best !== null) this.store.setTime(best);
  }

  buildBottomTabs() {
    document.querySelectorAll('.bottom-tab').forEach(tab => {
      tab.addEventListener('click', () => this.setBottomTab(tab.dataset.tab));
    });
  }

  setBottomTab(name) {
    this.bottomTab = name;
    document.querySelectorAll('.bottom-tab').forEach(t => t.classList.toggle('active', t.dataset.tab === name));
    document.querySelectorAll('.bottom-pane').forEach(p => p.classList.remove('active'));
    const pane = document.getElementById(name + '-panel');
    if (pane) pane.classList.add('active');
    if (name === 'curve' && this.curveEditor) { this.curveEditor.resize(); this.curveEditor.refresh(); }
    if (name === 'node' && this.nodeEditor) { this.nodeEditor.resize(); this.nodeEditor.refresh(); }
    if (name === 'timeline' && this.timeline) { this.timeline.resize(); this.timeline.refresh(); }
  }

  buildViewBar() {
    document.getElementById('btn-zoom-in').addEventListener('click', () => this.runCommand('zoom-in'));
    document.getElementById('btn-zoom-out').addEventListener('click', () => this.runCommand('zoom-out'));
    document.getElementById('btn-zoom-fit').addEventListener('click', () => this.runCommand('zoom-fit'));
    document.getElementById('chk-grid').addEventListener('change', (e) => { this.showGrid = e.target.checked; this.markDirty(); });
    document.getElementById('chk-path').addEventListener('change', (e) => { this.showPath = e.target.checked; this.markDirty(); });
    document.getElementById('chk-gizmo').addEventListener('change', (e) => { this.showGizmo = e.target.checked; this.markDirty(); });
  }

  // ============ 刷新 ============
  refreshAll() {
    this.refreshProjectPanel();
    this.refreshCompTabs();
    this.refreshTransport();
    if (this.timeline) this.timeline.refresh();
    if (this.propsPanel) this.propsPanel.refresh();
    if (this.curveEditor && this.bottomTab === 'curve') this.curveEditor.refresh();
    if (this.nodeEditor && this.bottomTab === 'node') this.nodeEditor.refresh();
    this.markDirty();
    this.updateExprStatus();
  }

  updateExprStatus() {
    const el2 = document.getElementById('status-expr');
    if (!el2) return;
    const errs = [...this.store.evalCtx.errors.values()];
    if (errs.length) {
      el2.textContent = '⚠ 表达式错误: ' + errs[0].msg;
    } else el2.textContent = '';
  }
}
