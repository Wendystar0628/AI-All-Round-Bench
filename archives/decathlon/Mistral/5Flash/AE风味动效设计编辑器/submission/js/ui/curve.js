// 曲线编辑器：值曲线 / 速度曲线，关键帧与缓动手柄可拖动编辑
import { el, clear } from './dom.js';
import { listAnimatableProps, getProp } from '../core/model.js';
import { evalProp, propSpeed } from '../core/eval.js';
import { clamp, deepClone, uid, formatTime } from '../core/util.js';
import { sortKeys } from '../core/props.js';

export class CurveEditor {
  constructor(app) {
    this.app = app;
    this.store = app.store;
    this.panel = document.getElementById('curve-panel');
    this.mode = 'value'; // value | speed
    this.enabled = new Set(); // 启用的属性 path
    this.pxPerSec = 80;
    this.scrollX = 0;
    this.selectedKey = null;
    this.build();
  }

  get comp() { return this.store.activeComp; }

  build() {
    clear(this.panel);
    this.list = el('div', { class: 'curve-list' });
    this.main = el('div', { class: 'curve-main' });
    this.canvas = el('canvas', { id: 'curve-canvas' });
    this.main.appendChild(this.canvas);
    this.toolbar = el('div', { class: 'curve-toolbar' },
      el('button', { class: 'active', 'data-mode': 'value', onclick: (e) => this.setMode('value', e) }, '值曲线'),
      el('button', { 'data-mode': 'speed', onclick: (e) => this.setMode('speed', e) }, '速度曲线'),
      el('button', { onclick: () => this.zoomFit() }, '适配'));
    this.main.appendChild(this.toolbar);
    this.panel.appendChild(this.list);
    this.panel.appendChild(this.main);
    this.ctx = this.canvas.getContext('2d');
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.main);
    this.bindEvents();
    this.resize();
  }

  setMode(mode, e) {
    this.mode = mode;
    this.toolbar.querySelectorAll('button[data-mode]').forEach(b => b.classList.toggle('active', b.dataset.mode === mode));
    this.draw();
  }

  zoomFit() {
    const comp = this.comp;
    if (!comp) return;
    this.pxPerSec = (this.cssW - 40) / Math.max(0.1, comp.duration);
    this.scrollX = 20;
    this.draw();
  }

  resize() {
    const w = this.main.clientWidth, h = this.main.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = w * dpr; this.canvas.height = h * dpr;
    this.canvas.style.width = w + 'px'; this.canvas.style.height = h + 'px';
    this.dpr = dpr; this.cssW = w; this.cssH = h;
    this.draw();
  }

  timeToX(t) { return this.scrollX + t * this.pxPerSec; }
  xToTime(x) { return (x - this.scrollX) / this.pxPerSec; }

  // 当前显示的属性列表
  currentProps() {
    const comp = this.comp;
    if (!comp) return [];
    const sels = this.app.selectedLayers();
    const out = [];
    for (const layer of sels) {
      for (const p of listAnimatableProps(layer)) {
        if (!p.prop.animated && !p.prop.exprOn) continue;
        if (p.prop.type === 'path' || p.prop.type === 'string' || p.prop.type === 'bool' || p.prop.type === 'enum') continue;
        out.push({ layer, path: p.path, prop: p.prop, label: layer.name + ' · ' + p.label });
      }
    }
    return out;
  }

  refresh() {
    clear(this.list);
    const props = this.currentProps();
    if (!props.length) {
      this.list.appendChild(el('div', { class: 'hint-text', style: { padding: '8px' } }, '选择含有关键帧或表达式的图层，其可动画属性将显示在这里。'));
    }
    for (const p of props) {
      const key = p.layer.id + '|' + p.path;
      if (!this.enabled.has(key) && this.enabled.size === 0) this.enabled.add(key);
      const item = el('div', { class: 'cl-item' + (this.enabled.has(key) ? ' active' : '') },
        el('input', { type: 'checkbox', checked: this.enabled.has(key) ? 'checked' : null, onchange: (e) => {
          if (e.target.checked) this.enabled.add(key); else this.enabled.delete(key);
          this.refresh();
        } }),
        el('span', {}, p.label));
      item.addEventListener('click', (e) => {
        if (e.target.tagName === 'INPUT') return;
        if (this.enabled.has(key)) this.enabled.delete(key); else this.enabled.add(key);
        this.refresh();
      });
      this.list.appendChild(item);
    }
    this.draw();
  }

  bindEvents() {
    const c = this.canvas;
    c.addEventListener('mousedown', (e) => this.onMouseDown(e));
    window.addEventListener('mousemove', (e) => this.onMouseMove(e));
    window.addEventListener('mouseup', () => {
      if (this.drag && (this.drag.type === 'key' || this.drag.type === 'handle-out' || this.drag.type === 'handle-in')) {
        this.store.endAction();
        this.app.invalidateCaches();
        this.app.refreshAll();
      }
      this.drag = null;
    });
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (e.ctrlKey) {
        const rect = c.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const t = this.xToTime(x);
        this.pxPerSec = clamp(this.pxPerSec * (e.deltaY < 0 ? 1.2 : 1 / 1.2), 2, 3000);
        this.scrollX = x - t * this.pxPerSec;
      } else this.scrollX -= e.deltaY;
      this.draw();
    }, { passive: false });
  }

  localPos(e) {
    const rect = this.canvas.getBoundingClientRect();
    return [e.clientX - rect.left, e.clientY - rect.top];
  }

  // 计算曲线采样与值域
  computeCurves() {
    const comp = this.comp;
    const props = this.currentProps().filter(p => this.enabled.has(p.layer.id + '|' + p.path));
    const curves = [];
    let minV = Infinity, maxV = -Infinity;
    const t0 = 0, t1 = comp.duration;
    for (const p of props) {
      const N = 120;
      const pts = [];
      for (let i = 0; i <= N; i++) {
        const t = t0 + (t1 - t0) * (i / N);
        let v;
        if (this.mode === 'speed') v = propSpeed(this.store.evalCtx, comp, p.layer, p.path, t);
        else {
          v = evalProp(this.store.evalCtx, comp, p.layer, p.path, t);
          if (Array.isArray(v)) v = v[0]; // 多分量取第一分量显示
        }
        if (typeof v !== 'number' || isNaN(v)) v = 0;
        pts.push([t, v]);
        minV = Math.min(minV, v); maxV = Math.max(maxV, v);
      }
      curves.push({ ...p, pts });
    }
    if (minV === Infinity) { minV = 0; maxV = 1; }
    if (maxV - minV < 1e-6) { maxV += 1; minV -= 1; }
    const pad = (maxV - minV) * 0.15;
    return { curves, minV: minV - pad, maxV: maxV + pad };
  }

  valueToY(v, minV, maxV) {
    const h = this.cssH - 40;
    return 20 + h - ((v - minV) / (maxV - minV)) * h;
  }
  yToValue(y, minV, maxV) {
    const h = this.cssH - 40;
    return minV + (1 - (y - 20) / h) * (maxV - minV);
  }

  draw() {
    const ctx = this.ctx;
    const comp = this.comp;
    if (!ctx || !comp || !this.cssW) return;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.cssW, this.cssH);
    ctx.fillStyle = '#1a1c22';
    ctx.fillRect(0, 0, this.cssW, this.cssH);
    const { curves, minV, maxV } = this.computeCurves();
    // 网格
    ctx.strokeStyle = 'rgba(120,130,150,0.12)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 10; i++) {
      const y = 20 + (this.cssH - 40) * (i / 10);
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(this.cssW, y); ctx.stroke();
    }
    // 时间刻度
    ctx.fillStyle = '#6b7280';
    ctx.font = '10px Consolas, monospace';
    const step = Math.max(0.5, Math.ceil(comp.duration / 10));
    for (let t = 0; t <= comp.duration; t += step) {
      const x = this.timeToX(t);
      ctx.fillText(formatTime(t, comp.fps), x + 2, this.cssH - 6);
      ctx.strokeStyle = 'rgba(120,130,150,0.2)';
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, this.cssH - 20); ctx.stroke();
    }
    // 曲线
    const colors = ['#e8a33d', '#6fb3e0', '#98c379', '#c678dd', '#e06c75', '#ffd479'];
    curves.forEach((c, ci) => {
      ctx.strokeStyle = colors[ci % colors.length];
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      c.pts.forEach(([t, v], i) => {
        const x = this.timeToX(t), y = this.valueToY(v, minV, maxV);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      });
      ctx.stroke();
      // 关键帧点
      if (this.mode === 'value') {
        for (const k of c.prop.keys) {
          const v = Array.isArray(k.value) ? k.value[0] : k.value;
          if (typeof v !== 'number') continue;
          const x = this.timeToX(k.time), y = this.valueToY(v, minV, maxV);
          const selected = this.selectedKey && this.selectedKey.keyId === k.id;
          ctx.fillStyle = selected ? '#ffc46b' : colors[ci % colors.length];
          ctx.strokeStyle = '#1a1c22';
          ctx.beginPath(); ctx.arc(x, y, selected ? 5 : 4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        }
      }
    });
    // 选中关键帧的缓动手柄
    if (this.selectedKey && this.mode === 'value') {
      const comp2 = this.comp;
      const layer = comp2.layers.find(l => l.id === this.selectedKey.layerId);
      if (layer) {
        const prop = getProp(layer, this.selectedKey.propPath);
        const k = prop && prop.keys.find(k => k.id === this.selectedKey.keyId);
        const idx = prop && prop.keys.indexOf(k);
        if (k && idx >= 0 && idx < prop.keys.length - 1) {
          const k1 = prop.keys[idx + 1];
          const v0 = Array.isArray(k.value) ? k.value[0] : k.value;
          const v1 = Array.isArray(k1.value) ? k1.value[0] : k1.value;
          if (typeof v0 === 'number' && typeof v1 === 'number') {
            const x0 = this.timeToX(k.time), y0 = this.valueToY(v0, minV, maxV);
            const x1 = this.timeToX(k1.time), y1 = this.valueToY(v1, minV, maxV);
            const ox = x0 + (k.tOut?.x ?? 0.33) * (x1 - x0);
            const oy = y0 + (k.tOut?.y ?? 0.33) * (y1 - y0);
            const ix = x1 - (k1.tIn?.x ?? 0.33) * (x1 - x0);
            const iy = y1 - (k1.tIn?.y ?? 0.33) * (y1 - y0);
            ctx.strokeStyle = 'rgba(111,179,224,0.8)';
            ctx.lineWidth = 1;
            ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(ox, oy); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(ix, iy); ctx.stroke();
            ctx.fillStyle = '#6fb3e0';
            ctx.beginPath(); ctx.arc(ox, oy, 4, 0, Math.PI * 2); ctx.fill();
            ctx.beginPath(); ctx.arc(ix, iy, 4, 0, Math.PI * 2); ctx.fill();
            this._handles = { k, k1, x0, y0, x1, y1, ox, oy, ix, iy, minV, maxV };
          }
        }
      }
    }
    // 播放头
    const px = this.timeToX(this.store.time);
    ctx.strokeStyle = '#e06c75';
    ctx.beginPath(); ctx.moveTo(px, 0); ctx.lineTo(px, this.cssH); ctx.stroke();
  }

  onMouseDown(e) {
    const [x, y] = this.localPos(e);
    const comp = this.comp;
    if (!comp) return;
    // 手柄命中
    if (this._handles) {
      const h = this._handles;
      if (Math.hypot(x - h.ox, y - h.oy) < 7) { this.drag = { type: 'handle-out' }; this.store.beginAction('缓动'); return; }
      if (Math.hypot(x - h.ix, y - h.iy) < 7) { this.drag = { type: 'handle-in' }; this.store.beginAction('缓动'); return; }
    }
    // 关键帧命中
    const { curves, minV, maxV } = this.computeCurves();
    for (const c of curves) {
      if (this.mode !== 'value') break;
      for (const k of c.prop.keys) {
        const v = Array.isArray(k.value) ? k.value[0] : k.value;
        if (typeof v !== 'number') continue;
        const kx = this.timeToX(k.time), ky = this.valueToY(v, minV, maxV);
        if (Math.hypot(x - kx, y - ky) < 7) {
          this.selectedKey = { layerId: c.layer.id, propPath: c.path, keyId: k.id };
          this.store.beginAction('编辑关键帧');
          this.drag = { type: 'key', layer: c.layer, path: c.path, prop: c.prop, key: k, startX: x, startY: y, origTime: k.time, origValue: deepClone(k.value), minV, maxV };
          this.draw();
          return;
        }
      }
    }
    // 空白：移动播放头
    this.store.setTime(clamp(this.xToTime(x), 0, comp.duration));
    this.app.refreshTransport();
    this.selectedKey = null;
    this.draw();
  }

  onMouseMove(e) {
    const d = this.drag;
    if (!d) return;
    const [x, y] = this.localPos(e);
    const comp = this.comp;
    if (d.type === 'key') {
      const dt = (x - d.startX) / this.pxPerSec;
      d.key.time = Math.max(0, d.origTime + dt);
      const nv = this.yToValue(y, d.minV, d.maxV);
      if (typeof d.origValue === 'number') d.key.value = nv;
      else if (Array.isArray(d.origValue)) { const nv2 = deepClone(d.origValue); nv2[0] = nv; d.key.value = nv2; }
      sortKeys(d.prop);
      this.store.touch();
      this.app.invalidateCaches();
      this.app.markDirty();
      this.draw();
      return;
    }
    if (d.type === 'handle-out' && this._handles) {
      const h = this._handles;
      const nx = clamp((x - h.x0) / (h.x1 - h.x0), 0, 1);
      const ny = clamp((y - h.y0) / (h.y1 - h.y0), -0.5, 1.5);
      h.k.tOut = { x: nx, y: ny };
      h.k.outI = 'bezier';
      this.store.touch();
      this.app.invalidateCaches();
      this.app.markDirty();
      this.draw();
      return;
    }
    if (d.type === 'handle-in' && this._handles) {
      const h = this._handles;
      const nx = clamp((h.x1 - x) / (h.x1 - h.x0), 0, 1);
      const ny = clamp((h.y1 - y) / (h.y1 - h.y0), -0.5, 1.5);
      h.k1.tIn = { x: nx, y: ny };
      h.k1.inI = 'bezier';
      this.store.touch();
      this.app.invalidateCaches();
      this.app.markDirty();
      this.draw();
      return;
    }
  }
}
