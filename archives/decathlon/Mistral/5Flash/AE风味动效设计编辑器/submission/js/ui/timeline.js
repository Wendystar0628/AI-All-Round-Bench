// 时间轴面板：图层行、关键帧、播放头、工作区、缩放吸附
import { el, clear } from './dom.js';
import { LAYER_TYPES, getProp, listAnimatableProps } from '../core/model.js';
import { evalProp } from '../core/eval.js';
import { formatTime, clamp, uid, deepClone } from '../core/util.js';
import { sortKeys } from '../core/props.js';

const ROW_H = 24;
const PROP_ROW_H = 20;
const RULER_H = 26;
const LABEL_W = 208;

export class Timeline {
  constructor(app) {
    this.app = app;
    this.store = app.store;
    this.panel = document.getElementById('timeline-panel');
    this.pxPerSec = 80;
    this.scrollX = 0;
    this.scrollY = 0;
    this.build();
  }

  get comp() { return this.store.activeComp; }

  build() {
    clear(this.panel);
    this.toolbar = el('div', { class: 'tl-toolbar' });
    this.main = el('div', { class: 'tl-main' });
    this.labels = el('div', { class: 'tl-labels' });
    this.labelsInner = el('div', { class: 'tl-labels-inner' });
    this.labels.appendChild(this.labelsInner);
    this.canvasWrap = el('div', { class: 'tl-canvas-wrap' });
    this.canvas = el('canvas', { id: 'tl-canvas' });
    this.canvasWrap.appendChild(this.canvas);
    this.main.appendChild(this.labels);
    this.main.appendChild(this.canvasWrap);
    this.panel.appendChild(this.toolbar);
    this.panel.appendChild(this.main);
    this.buildToolbar();
    this.ctx = this.canvas.getContext('2d');
    this.bindEvents();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.canvasWrap);
    this.resize();
  }

  buildToolbar() {
    clear(this.toolbar);
    const mk = (label, title, fn) => {
      const b = el('button', { title }, label);
      b.addEventListener('click', fn);
      return b;
    };
    this.toolbar.appendChild(mk('＋关键帧', '在当前时间为选中属性添加关键帧', () => this.addKeyframesAtTime()));
    this.toolbar.appendChild(mk('⛶ 适配', '时间轴适应工作区', () => this.zoomFit()));
    this.toolbar.appendChild(mk('−', '缩小时间轴', () => this.zoomBy(1 / 1.3)));
    this.toolbar.appendChild(mk('＋', '放大时间轴', () => this.zoomBy(1.3)));
    this.toolbar.appendChild(el('span', { style: { flex: '1' } }));
    this.toolbar.appendChild(el('span', { style: { color: '#6b7280' } }, '滚轮滚动 · Ctrl+滚轮缩放 · 拖动关键帧移动 · Alt+拖动拉伸'));
  }

  addKeyframesAtTime() {
    const app = this.app;
    const sels = app.selectedLayers();
    if (!sels.length) { app.setStatus('请先选择图层'); return; }
    const t = this.store.time;
    this.store.mutate('添加关键帧', () => {
      for (const layer of sels) {
        for (const { path, prop } of listAnimatableProps(layer)) {
          if (prop.type === 'path' || prop.type === 'string') continue;
          if (!prop.animated) continue; // 只给已开启动画的属性加关键帧
          const v = evalProp(this.store.evalCtx, this.comp, layer, path, t);
          setKeyAtLocal(prop, t, v);
        }
      }
    });
    app.invalidateCaches();
    app.refreshAll();
  }

  zoomFit() {
    const comp = this.comp;
    if (!comp) return;
    const w = this.canvasWrap.clientWidth;
    this.pxPerSec = w / Math.max(0.1, comp.workEnd - comp.workStart);
    this.scrollX = -comp.workStart * this.pxPerSec;
    this.refresh();
  }
  zoomBy(f) {
    this.pxPerSec = clamp(this.pxPerSec * f, 2, 2000);
    this.refresh();
  }

  resize() {
    const w = this.canvasWrap.clientWidth, h = this.canvasWrap.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = w * dpr;
    this.canvas.height = h * dpr;
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
    this.dpr = dpr;
    this.cssW = w; this.cssH = h;
    this.refresh();
  }

  timeToX(t) { return this.scrollX + t * this.pxPerSec; }
  xToTime(x) { return (x - this.scrollX) / this.pxPerSec; }

  // 行布局：返回 [{type:'layer'|'prop', layer, prop?, path?, y, h}]
  layoutRows() {
    const comp = this.comp;
    const rows = [];
    if (!comp) return rows;
    let y = RULER_H - this.scrollY;
    for (const layer of comp.layers) {
      rows.push({ type: 'layer', layer, y, h: ROW_H });
      y += ROW_H;
      if (!layer.collapsed) {
        const props = listAnimatableProps(layer).filter(p => p.prop.animated && p.prop.keys.length);
        for (const p of props) {
          rows.push({ type: 'prop', layer, prop: p.prop, path: p.path, label: p.label, y, h: PROP_ROW_H });
          y += PROP_ROW_H;
        }
      }
    }
    return rows;
  }

  refresh() {
    if (!this.comp) return;
    this.refreshLabels();
    this.draw();
  }

  refreshLabels() {
    clear(this.labelsInner);
    const comp = this.comp;
    if (!comp) return;
    const rows = this.layoutRows();
    this.labelsInner.style.transform = `translateY(${-this.scrollY + RULER_H}px)`;
    // 标尺占位
    const spacer = el('div', { style: { height: RULER_H + 'px', borderBottom: '1px solid #3a3f4d' } });
    this.labelsInner.appendChild(spacer);
    for (const row of rows) {
      if (row.type === 'layer') {
        const layer = row.layer;
        const selected = this.store.selection.layers.includes(layer.id);
        const rowEl = el('div', {
          class: 'tl-layer-row' + (selected ? ' selected' : ''),
          style: { height: ROW_H + 'px' },
        },
          el('span', {
            class: 'sw' + (layer.visible ? ' on' : ''), title: '显示/隐藏',
            onclick: (e) => { e.stopPropagation(); this.store.mutate('切换显示', () => layer.visible = !layer.visible); this.app.invalidateCaches(); this.app.refreshAll(); },
          }, layer.visible ? '◉' : '○'),
          el('span', {
            class: 'sw' + (layer.locked ? ' on' : ''), title: '锁定',
            onclick: (e) => { e.stopPropagation(); this.store.mutate('切换锁定', () => layer.locked = !layer.locked); this.app.refreshAll(); },
          }, layer.locked ? '锁' : '·'),
          el('span', { class: 'ic' }, LAYER_TYPES[layer.type]?.icon || '◆'),
          el('span', {
            class: 'nm', title: layer.name,
            ondblclick: async (e) => {
              e.stopPropagation();
              const { promptDialog } = await import('./dom.js');
              const name = await promptDialog('重命名图层', '名称', layer.name);
              if (name) { this.store.mutate('重命名', () => layer.name = name); this.app.refreshAll(); }
            },
          }, layer.name),
          el('span', {
            class: 'mb' + (layer.motionBlur ? ' on' : ''), title: '运动模糊开关',
            onclick: (e) => { e.stopPropagation(); this.store.mutate('运动模糊', () => layer.motionBlur = !layer.motionBlur); this.app.invalidateCaches(); this.app.refreshAll(); },
          }, 'MB'),
          el('span', {
            class: 'sw', title: '展开/折叠',
            onclick: (e) => { e.stopPropagation(); layer.collapsed = !layer.collapsed; this.refresh(); },
          }, layer.collapsed ? '▸' : '▾'));
        rowEl.addEventListener('click', (e) => {
          if (e.shiftKey) {
            const cur = new Set(this.store.selection.layers);
            if (cur.has(layer.id)) cur.delete(layer.id); else cur.add(layer.id);
            this.store.setSelection({ layers: [...cur], keys: [], props: [] });
          } else {
            this.store.setSelection({ layers: [layer.id], keys: [], props: [] });
          }
          this.app.refreshAll();
        });
        rowEl.addEventListener('contextmenu', (e) => { e.preventDefault(); this.layerContextMenu(e, layer); });
        this.labelsInner.appendChild(rowEl);
      } else {
        const rowEl = el('div', { class: 'tl-layer-row prop-row-tl indent-1', style: { height: PROP_ROW_H + 'px' } },
          el('span', { class: 'ic', style: { color: '#e8a33d' } }, '◆'),
          el('span', { class: 'nm' }, row.label));
        rowEl.addEventListener('click', () => {
          this.store.setSelection({ layers: [row.layer.id], keys: [], props: [{ layerId: row.layer.id, propPath: row.path }] });
          this.app.refreshAll();
        });
        this.labelsInner.appendChild(rowEl);
      }
    }
  }

  layerContextMenu(e, layer) {
    e.preventDefault();
    const app = this.app;
    const menu = document.getElementById('menu-dropdown');
    clear(menu);
    menu.style.left = e.clientX + 'px';
    menu.style.top = e.clientY + 'px';
    const items = [
      ['重命名…', async () => {
        const { promptDialog } = await import('./dom.js');
        const name = await promptDialog('重命名图层', '名称', layer.name);
        if (name) { this.store.mutate('重命名', () => layer.name = name); app.refreshAll(); }
      }],
      ['复制图层', () => app.runCommand('duplicate-layer')],
      ['删除图层', () => app.runCommand('delete-layer')],
      ['原位预合成', () => app.runCommand('precompose')],
      ['—', null],
      ['设置入点为当前时间', () => { this.store.mutate('入点', () => layer.inPoint = this.store.time); app.refreshAll(); }],
      ['设置出点为当前时间', () => { this.store.mutate('出点', () => layer.outPoint = this.store.time); app.refreshAll(); }],
      ['—', null],
      [layer.is3D ? '关闭三维图层' : '启用三维图层', () => { this.store.mutate('三维开关', () => layer.is3D = !layer.is3D); app.invalidateCaches(); app.refreshAll(); }],
      [layer.motionBlur ? '关闭运动模糊' : '启用运动模糊', () => { this.store.mutate('运动模糊', () => layer.motionBlur = !layer.motionBlur); app.invalidateCaches(); app.refreshAll(); }],
    ];
    for (const [label, fn] of items) {
      if (label === '—') { menu.appendChild(el('div', { class: 'menu-sep' })); continue; }
      const row = el('div', { class: 'menu-row' }, label);
      row.addEventListener('click', () => { app.closeMenu(); fn && fn(); });
      menu.appendChild(row);
    }
    menu.classList.add('open');
  }

  bindEvents() {
    const c = this.canvas;
    c.addEventListener('mousedown', (e) => this.onMouseDown(e));
    window.addEventListener('mousemove', (e) => this.onMouseMove(e));
    window.addEventListener('mouseup', (e) => this.onMouseUp(e));
    c.addEventListener('wheel', (e) => this.onWheel(e), { passive: false });
    c.addEventListener('dblclick', (e) => this.onDblClick(e));
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', (e) => this.onKey(e));
  }

  localPos(e) {
    const rect = this.canvas.getBoundingClientRect();
    return [e.clientX - rect.left, e.clientY - rect.top];
  }

  onWheel(e) {
    e.preventDefault();
    if (e.ctrlKey) {
      const [x] = this.localPos(e);
      const t = this.xToTime(x);
      this.pxPerSec = clamp(this.pxPerSec * (e.deltaY < 0 ? 1.2 : 1 / 1.2), 2, 2000);
      this.scrollX = x - t * this.pxPerSec;
    } else if (e.shiftKey) {
      this.scrollX -= e.deltaY;
    } else {
      this.scrollY = Math.max(0, this.scrollY + e.deltaY);
    }
    this.refresh();
  }

  hitKey(x, y) {
    const rows = this.layoutRows();
    for (const row of rows) {
      if (row.type !== 'prop') continue;
      if (y < row.y || y > row.y + row.h) continue;
      for (const k of row.prop.keys) {
        const kx = this.timeToX(k.time);
        if (Math.abs(x - kx) < 6 && Math.abs(y - (row.y + row.h / 2)) < 8) {
          return { row, key: k };
        }
      }
    }
    // 图层行上的关键帧（所有动画属性汇总）
    for (const row of rows) {
      if (row.type !== 'layer') continue;
      if (y < row.y || y > row.y + row.h) continue;
      for (const { path, prop } of listAnimatableProps(row.layer)) {
        if (!prop.animated) continue;
        for (const k of prop.keys) {
          const kx = this.timeToX(k.time);
          if (Math.abs(x - kx) < 5 && Math.abs(y - (row.y + row.h / 2)) < 7) {
            return { row: { type: 'prop', layer: row.layer, prop, path }, key: k };
          }
        }
      }
    }
    return null;
  }

  onMouseDown(e) {
    if (e.button !== 0) return;
    const [x, y] = this.localPos(e);
    this.drag = null;
    const comp = this.comp;
    if (!comp) return;
    if (y < RULER_H) {
      // 标尺：擦洗播放头 / 拖动工作区
      const workY = 4;
      if (y < 12) {
        // 工作区条
        const wsX = this.timeToX(comp.workStart), weX = this.timeToX(comp.workEnd);
        if (Math.abs(x - wsX) < 6) { this.drag = { type: 'work-start' }; this.store.beginAction('工作区'); return; }
        if (Math.abs(x - weX) < 6) { this.drag = { type: 'work-end' }; this.store.beginAction('工作区'); return; }
        if (x > wsX && x < weX) { this.drag = { type: 'work-move', startX: x, ws: comp.workStart, we: comp.workEnd }; this.store.beginAction('工作区'); return; }
      }
      this.drag = { type: 'scrub' };
      this.store.playing = false;
      if (this.app.audio) this.app.audio.stop();
      this.store.setTime(clamp(this.xToTime(x), 0, comp.duration));
      this.app.refreshTransport();
      return;
    }
    // 关键帧命中
    const hit = this.hitKey(x, y);
    if (hit) {
      const kref = { layerId: hit.row.layer.id, propPath: hit.row.path, keyId: hit.key.id };
      let keys;
      if (e.shiftKey) {
        const cur = [...this.store.selection.keys];
        const idx = cur.findIndex(k => k.keyId === hit.key.id);
        if (idx >= 0) cur.splice(idx, 1); else cur.push(kref);
        keys = cur;
      } else if (!this.store.selection.keys.some(k => k.keyId === hit.key.id)) {
        keys = [kref];
      } else {
        keys = this.store.selection.keys;
      }
      this.store.setSelection({ layers: [hit.row.layer.id], keys, props: [] });
      this.store.beginAction('移动关键帧');
      this.drag = { type: 'keys', startX: x, alt: e.altKey, moved: false, origTimes: keys.map(kref2 => {
        const layer = comp.layers.find(l => l.id === kref2.layerId);
        const prop = layer && getProp(layer, kref2.propPath);
        const k = prop && prop.keys.find(k => k.id === kref2.keyId);
        return k ? k.time : 0;
      }) };
      this.app.refreshAll();
      return;
    }
    // 图层条（入出点）
    const rows = this.layoutRows();
    for (const row of rows) {
      if (row.type !== 'layer') continue;
      if (y < row.y || y > row.y + row.h) continue;
      const layer = row.layer;
      const inX = this.timeToX(layer.inPoint), outX = this.timeToX(layer.outPoint);
      if (Math.abs(x - inX) < 5) { this.drag = { type: 'trim-in', layer }; this.store.beginAction('裁剪入点'); return; }
      if (Math.abs(x - outX) < 5) { this.drag = { type: 'trim-out', layer }; this.store.beginAction('裁剪出点'); return; }
      if (x > inX && x < outX) {
        // 点击条身：选中图层并移动播放头
        this.store.setSelection({ layers: [layer.id], keys: [], props: [] });
        this.app.refreshAll();
        this.drag = { type: 'scrub' };
        this.store.setTime(clamp(this.xToTime(x), 0, comp.duration));
        return;
      }
    }
    // 空白：框选关键帧
    this.drag = { type: 'key-marquee', startX: x, startY: y, curX: x, curY: y };
    if (!e.shiftKey) this.store.setSelection({ layers: this.store.selection.layers, keys: [], props: [] });
  }

  onMouseMove(e) {
    const d = this.drag;
    if (!d) return;
    const [x, y] = this.localPos(e);
    const comp = this.comp;
    if (!comp) return;
    if (d.type === 'scrub') {
      this.store.setTime(clamp(this.xToTime(x), 0, comp.duration));
      this.app.refreshTransport();
      this.draw();
      return;
    }
    if (d.type === 'work-start') {
      comp.workStart = clamp(this.xToTime(x), 0, comp.workEnd - 0.1);
      this.store.touch(); this.draw(); return;
    }
    if (d.type === 'work-end') {
      comp.workEnd = clamp(this.xToTime(x), comp.workStart + 0.1, comp.duration);
      this.store.touch(); this.draw(); return;
    }
    if (d.type === 'work-move') {
      const dt = (x - d.startX) / this.pxPerSec;
      const span = d.we - d.ws;
      comp.workStart = clamp(d.ws + dt, 0, comp.duration - span);
      comp.workEnd = comp.workStart + span;
      this.store.touch(); this.draw(); return;
    }
    if (d.type === 'keys') {
      const dt = (x - d.startX) / this.pxPerSec;
      if (Math.abs(x - d.startX) > 2) d.moved = true;
      const sel = this.store.selection.keys;
      if (d.alt) {
        // 拉伸：以最早选中关键帧为锚点按比例缩放
        let minT = Infinity;
        sel.forEach((kref, i) => { minT = Math.min(minT, d.origTimes[i]); });
        sel.forEach((kref, i) => {
          const layer = comp.layers.find(l => l.id === kref.layerId);
          const prop = layer && getProp(layer, kref.propPath);
          const k = prop && prop.keys.find(k => k.id === kref.keyId);
          if (!k) return;
          const factor = 1 + dt / Math.max(0.05, (d.origTimes[i] - minT) + 0.05);
          k.time = Math.max(0, minT + (d.origTimes[i] - minT) * Math.max(0.05, factor));
        });
      } else {
        sel.forEach((kref, i) => {
          const layer = comp.layers.find(l => l.id === kref.layerId);
          const prop = layer && getProp(layer, kref.propPath);
          const k = prop && prop.keys.find(k => k.id === kref.keyId);
          if (!k) return;
          k.time = Math.max(0, d.origTimes[i] + dt);
        });
      }
      // 吸附到帧
      const fps = comp.fps;
      sel.forEach((kref) => {
        const layer = comp.layers.find(l => l.id === kref.layerId);
        const prop = layer && getProp(layer, kref.propPath);
        const k = prop && prop.keys.find(k => k.id === kref.keyId);
        if (k) k.time = Math.round(k.time * fps) / fps;
      });
      sel.forEach((kref) => {
        const layer = comp.layers.find(l => l.id === kref.layerId);
        const prop = layer && getProp(layer, kref.propPath);
        if (prop) sortKeys(prop);
      });
      this.store.touch();
      this.app.invalidateCaches();
      this.draw();
      this.app.markDirty();
      return;
    }
    if (d.type === 'trim-in') {
      d.layer.inPoint = clamp(this.xToTime(x), 0, d.layer.outPoint - 0.05);
      this.store.touch(); this.draw(); this.app.markDirty(); return;
    }
    if (d.type === 'trim-out') {
      d.layer.outPoint = clamp(this.xToTime(x), d.layer.inPoint + 0.05, comp.duration);
      this.store.touch(); this.draw(); this.app.markDirty(); return;
    }
    if (d.type === 'key-marquee') {
      d.curX = x; d.curY = y;
      this.draw();
      return;
    }
  }

  onMouseUp(e) {
    const d = this.drag;
    this.drag = null;
    if (!d) return;
    if (['work-start', 'work-end', 'work-move', 'keys', 'trim-in', 'trim-out'].includes(d.type)) {
      this.store.endAction();
      this.app.invalidateCaches();
      this.app.refreshAll();
      return;
    }
    if (d.type === 'key-marquee') {
      const x0 = Math.min(d.startX, d.curX), x1 = Math.max(d.startX, d.curX);
      const y0 = Math.min(d.startY, d.curY), y1 = Math.max(d.startY, d.curY);
      if (x1 - x0 > 4 || y1 - y0 > 4) {
        const comp = this.comp;
        const keys = [];
        for (const layer of comp.layers) {
          for (const { path, prop } of listAnimatableProps(layer)) {
            if (!prop.animated) continue;
            for (const k of prop.keys) {
              const kx = this.timeToX(k.time);
              // 找到该属性所在行
              const rows = this.layoutRows();
              const row = rows.find(r => r.type === 'prop' && r.layer === layer && r.path === path)
                || rows.find(r => r.type === 'layer' && r.layer === layer);
              if (!row) continue;
              const ky = row.y + row.h / 2;
              if (kx >= x0 && kx <= x1 && ky >= y0 && ky <= y1) {
                keys.push({ layerId: layer.id, propPath: path, keyId: k.id });
              }
            }
          }
        }
        this.store.setSelection({ layers: this.store.selection.layers, keys, props: [] });
        this.app.refreshAll();
      }
      this.draw();
    }
  }

  onDblClick(e) {
    const [x, y] = this.localPos(e);
    const hit = this.hitKey(x, y);
    if (hit) {
      // 双击关键帧：切换保持/线性
      this.store.mutate('插值方式', () => {
        const k = hit.key;
        if (k.outI === 'hold') { k.outI = 'linear'; k.inI = 'linear'; }
        else { k.outI = 'hold'; k.inI = 'hold'; }
      });
      this.app.invalidateCaches();
      this.app.refreshAll();
    }
  }

  onKey(e) {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    if ((e.key === 'Delete' || e.key === 'Backspace') && this.store.selection.keys.length) {
      e.preventDefault();
      this.deleteSelectedKeys();
    }
  }

  deleteSelectedKeys() {
    const comp = this.comp;
    const sel = this.store.selection.keys;
    if (!sel.length) return;
    this.store.mutate('删除关键帧', () => {
      for (const kref of sel) {
        const layer = comp.layers.find(l => l.id === kref.layerId);
        if (!layer) continue;
        const prop = getProp(layer, kref.propPath);
        if (!prop) continue;
        prop.keys = prop.keys.filter(k => k.id !== kref.keyId);
        if (!prop.keys.length) prop.animated = false;
      }
      this.store.setSelection({ layers: this.store.selection.layers, keys: [], props: [] });
    });
    this.app.invalidateCaches();
    this.app.refreshAll();
  }

  // ---- 绘制 ----
  draw() {
    const ctx = this.ctx;
    const comp = this.comp;
    if (!ctx || !comp) return;
    const dpr = this.dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, this.cssW, this.cssH);
    ctx.fillStyle = '#1e2026';
    ctx.fillRect(0, 0, this.cssW, this.cssH);
    const rows = this.layoutRows();
    // 行背景
    for (const row of rows) {
      if (row.y + row.h < RULER_H || row.y > this.cssH) continue;
      if (row.type === 'layer') {
        const selected = this.store.selection.layers.includes(row.layer.id);
        ctx.fillStyle = selected ? 'rgba(232,163,61,0.12)' : (rows.indexOf(row) % 2 ? '#22252d' : '#1e2026');
        ctx.fillRect(0, row.y, this.cssW, row.h);
        // 图层条
        const inX = this.timeToX(row.layer.inPoint), outX = this.timeToX(row.layer.outPoint);
        ctx.fillStyle = row.layer.visible ? 'rgba(111,179,224,0.35)' : 'rgba(120,120,130,0.2)';
        ctx.fillRect(inX, row.y + 4, Math.max(2, outX - inX), row.h - 8);
        ctx.strokeStyle = 'rgba(111,179,224,0.7)';
        ctx.strokeRect(inX, row.y + 4, Math.max(2, outX - inX), row.h - 8);
        // 音频波形
        if (row.layer.type === 'audio') this.drawAudioWave(ctx, row.layer, inX, outX, row.y + 4, row.h - 8);
      } else {
        ctx.fillStyle = '#1a1c22';
        ctx.fillRect(0, row.y, this.cssW, row.h);
      }
    }
    // 标尺
    ctx.fillStyle = '#22252d';
    ctx.fillRect(0, 0, this.cssW, RULER_H);
    ctx.strokeStyle = '#3a3f4d';
    ctx.beginPath(); ctx.moveTo(0, RULER_H - 0.5); ctx.lineTo(this.cssW, RULER_H - 0.5); ctx.stroke();
    // 时间刻度
    const fps = comp.fps;
    let step = 1;
    const candidates = [1 / fps, 0.1, 0.25, 0.5, 1, 2, 5, 10, 30, 60];
    for (const c of candidates) { if (c * this.pxPerSec >= 60) { step = c; break; } step = c; }
    ctx.fillStyle = '#9aa0ae';
    ctx.font = '10px Consolas, monospace';
    ctx.textAlign = 'left';
    const t0 = Math.max(0, this.xToTime(0));
    const t1 = this.xToTime(this.cssW);
    for (let t = Math.floor(t0 / step) * step; t <= t1; t += step) {
      const x = this.timeToX(t);
      ctx.strokeStyle = '#3a3f4d';
      ctx.beginPath(); ctx.moveTo(x, RULER_H - 6); ctx.lineTo(x, RULER_H); ctx.stroke();
      ctx.fillText(formatTime(t, fps), x + 3, 11);
    }
    // 工作区
    const wsX = this.timeToX(comp.workStart), weX = this.timeToX(comp.workEnd);
    ctx.fillStyle = comp.loop ? 'rgba(232,163,61,0.25)' : 'rgba(154,160,174,0.2)';
    ctx.fillRect(wsX, 2, weX - wsX, 8);
    ctx.fillStyle = '#e8a33d';
    ctx.fillRect(wsX - 2, 2, 4, 10);
    ctx.fillRect(weX - 2, 2, 4, 10);
    // 关键帧
    for (const row of rows) {
      if (row.y + row.h < RULER_H || row.y > this.cssH) continue;
      if (row.type === 'prop') {
        for (const k of row.prop.keys) {
          this.drawKey(ctx, this.timeToX(k.time), row.y + row.h / 2, this.isKeySelected(row.layer.id, row.path, k.id), k);
        }
      } else {
        // 图层行：汇总显示该层所有关键帧（小菱形）
        for (const { path, prop } of listAnimatableProps(row.layer)) {
          if (!prop.animated) continue;
          for (const k of prop.keys) {
            this.drawKey(ctx, this.timeToX(k.time), row.y + row.h / 2, this.isKeySelected(row.layer.id, path, k.id), k, 4);
          }
        }
      }
    }
    // 播放头
    const px = this.timeToX(this.store.time);
    ctx.strokeStyle = '#e06c75';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(px, 0); ctx.lineTo(px, this.cssH); ctx.stroke();
    ctx.fillStyle = '#e06c75';
    ctx.beginPath();
    ctx.moveTo(px - 6, 0); ctx.lineTo(px + 6, 0); ctx.lineTo(px, 9);
    ctx.closePath(); ctx.fill();
    // 框选
    if (this.drag && this.drag.type === 'key-marquee') {
      const d = this.drag;
      ctx.strokeStyle = '#6fb3e0';
      ctx.fillStyle = 'rgba(111,179,224,0.1)';
      const x = Math.min(d.startX, d.curX), y = Math.min(d.startY, d.curY);
      ctx.fillRect(x, y, Math.abs(d.curX - d.startX), Math.abs(d.curY - d.startY));
      ctx.strokeRect(x, y, Math.abs(d.curX - d.startX), Math.abs(d.curY - d.startY));
    }
    ctx.textAlign = 'left';
  }

  isKeySelected(layerId, propPath, keyId) {
    return this.store.selection.keys.some(k => k.keyId === keyId);
  }

  drawKey(ctx, x, y, selected, k, size = 5) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = selected ? '#ffc46b' : (k.outI === 'hold' ? '#9aa0ae' : '#e8a33d');
    ctx.strokeStyle = selected ? '#fff' : '#8a6a33';
    ctx.lineWidth = 1;
    ctx.fillRect(-size / 2, -size / 2, size, size);
    ctx.strokeRect(-size / 2, -size / 2, size, size);
    ctx.restore();
  }

  drawAudioWave(ctx, layer, x, y, w, h) {
    // 由音色参数确定性生成波形预览
    const a = layer.audio;
    const seed = (a.freq.value || 220) * 7 + (a.gain.value || 0.4) * 100;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    ctx.strokeStyle = 'rgba(152,195,121,0.8)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    const midY = y + h / 2;
    const n = Math.max(2, Math.floor(w / 3));
    for (let i = 0; i <= n; i++) {
      const px = x + (i / n) * w;
      const tt = i / n;
      let amp = Math.sin(tt * Math.PI);
      const noise = Math.abs(Math.sin(i * 12.9898 + seed) * 43758.5453 % 1);
      amp *= (0.3 + 0.7 * noise) * (a.gain.value || 0.4);
      const py = midY - amp * h * 0.45 * Math.sin(i * 0.7 + seed);
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.restore();
  }
}

function setKeyAtLocal(prop, time, value) {
  // 局部实现，避免循环 imports
  let k = prop.keys.find(k => Math.abs(k.time - time) < 1e-4);
  if (k) { k.value = deepClone(value); return k; }
  k = { id: uid('key'), time, value: deepClone(value), outI: 'bezier', inI: 'bezier', tOut: { x: 0.33, y: 0.33 }, tIn: { x: 0.33, y: 0.33 }, sOut: null, sIn: null, spatial: 'auto' };
  prop.keys.push(k);
  sortKeys(prop);
  prop.animated = true;
  return k;
}
