// 显示设备：保存每个系统提交的显示内容，并把它画到根桌面里的相应位置。
// 它只按提交内容绘制，不持有任何子系统的应用逻辑。
import { drawList, fontOf } from './draw.js';
import { Renderer3D, resourceBytes } from './scene3d.js';

// 自动化属性里的本层窗口号改写为全局唯一的 “系统:窗口”
const globalWin = (nodeId, v) => (typeof v === 'string' && /^w\d+$/.test(v) ? nodeId + ':' + v : v);

function attrsFor(node, attrs) {
  const out = {};
  for (const k in attrs || {}) out[k] = attrs[k];
  out['data-system-id'] = node.id;
  if (out['data-window-id']) out['data-window-id'] = globalWin(node.id, out['data-window-id']);
  if (out['data-source-window-id']) out['data-source-window-id'] = globalWin(out['data-source-system-id'], out['data-source-window-id']);
  return out;
}

function setAttrs(el, attrs) {
  const prev = el._attrs || {};
  for (const k in prev) if (!(k in attrs)) el.removeAttribute(k);
  for (const k in attrs) if (prev[k] !== attrs[k]) el.setAttribute(k, attrs[k]);
  el._attrs = attrs;
}

const place = (el, x, y, w, h) => {
  const key = x + ',' + y + ',' + w + ',' + h;
  if (el._place === key) return;
  el._place = key;
  const s = el.style;
  s.left = x + 'px';
  s.top = y + 'px';
  s.width = w + 'px';
  s.height = h + 'px';
};

export class SurfaceView {
  constructor(display, node, id) {
    this.display = display;
    this.node = node;
    this.id = id;
    this.el = document.createElement('div');
    this.el.className = 'dsp-surf';
    this.canvas = document.createElement('canvas');
    this.el.append(this.canvas);
    this.hits = new Map();
    this.lastDraw = undefined;
    this.lastKey = '';
    this.lastScenes = [];
    this.sceneKeys = [];
    this.winId = null;
  }

  update(w, h) {
    const disp = this.node.disp;
    const draw = disp.surfaces[this.id];
    const scale = window.devicePixelRatio || 1;
    const key = w + 'x' + h + '@' + scale + '#' + this.display.epoch;
    let sceneChanged = false;
    for (let i = 0; i < this.sceneKeys.length; i++) {
      const e = disp.scenes[this.sceneKeys[i]];
      const last = this.lastScenes[i];
      if (!last || last.e !== e || last.v !== (e && e.v)) { sceneChanged = true; break; }
    }
    if (draw === this.lastDraw && key === this.lastKey && !sceneChanged) return;
    if (draw !== this.lastDraw || this.node !== this.hitsNode) this.updateHits(draw);
    this.lastDraw = draw;
    this.lastKey = key;
    const pw = Math.max(1, Math.round(w * scale)), ph = Math.max(1, Math.round(h * scale));
    if (this.canvas.width !== pw || this.canvas.height !== ph) {
      this.canvas.width = pw;
      this.canvas.height = ph;
      this.canvas.style.width = w + 'px';
      this.canvas.style.height = h + 'px';
    }
    const g = this.canvas.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, pw, ph);
    g.setTransform(scale, 0, 0, scale, 0, 0);
    this.sceneKeys = [];
    this.lastScenes = [];
    drawList(g, draw, (k, x, y, sw, sh) => {
      const sceneKey = k || this.id;
      const entry = disp.scenes[sceneKey];
      this.sceneKeys.push(sceneKey);
      this.lastScenes.push({ e: entry, v: entry && entry.v });
      if (!entry || !this.display.renderer.render(entry, g, x, y, sw, sh, scale)) {
        g.fillStyle = '#12152a';
        g.fillRect(x, y, sw, sh);
        g.fillStyle = '#8f97bd';
        g.font = fontOf(13, 500);
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(entry ? '画面设备恢复中…' : '等待场景数据…', x + sw / 2, y + sh / 2);
      }
    });
  }

  // 依据绘制列表中的 h 命令维护可访问的覆盖元素（自动化标识）
  updateHits(draw) {
    this.hitsNode = this.node;
    const seen = new Map();
    const wanted = [];
    for (const c of draw || []) {
      if (c[0] !== 'h') continue;
      const [, testid, x, y, w, h, label, attrs] = c;
      const a = attrsFor(this.node, attrs);
      // 应用窗口里的控件都标注所属窗口
      if (this.winId && !a['data-window-id']) a['data-window-id'] = this.winId;
      let key = testid + '|' + (a['data-app-id'] || '') + '|' + (a['data-file-path'] || '') + '|' + (a['data-value'] && a.role !== 'textbox' ? a['data-value'] : '')
        + '|' + (a['data-cell-address'] || '') + '|' + (a['data-target-system-id'] || '') + '|' + (a['data-tab-id'] || '');
      const n = seen.get(key) || 0;
      seen.set(key, n + 1);
      key += '#' + n;
      wanted.push({ key, testid, x, y, w, h, label, a });
    }
    const keep = new Set(wanted.map((h) => h.key));
    for (const [k, el] of this.hits) if (!keep.has(k)) { el.remove(); this.hits.delete(k); }
    for (const hit of wanted) {
      let el = this.hits.get(hit.key);
      if (!el) {
        el = document.createElement('div');
        el.className = 'dsp-hit';
        this.el.append(el);
        this.hits.set(hit.key, el);
      }
      const attrs = { ...hit.a, 'data-testid': hit.testid, 'aria-label': String(hit.label ?? hit.testid) };
      setAttrs(el, attrs);
      el.classList.toggle('passive', attrs['data-passive'] === 'true');
      place(el, hit.x, hit.y, hit.w, hit.h);
    }
  }
}

// 一个系统的屏幕：按布局层次摆放界面、分组（窗口）与嵌套子屏幕
export class ScreenView {
  constructor(display, node) {
    this.display = display;
    this.node = node;
    this.el = document.createElement('div');
    this.el.className = 'dsp-screen';
    this.el.setAttribute('data-system-id', node.id);
    this.items = new Map();
    this.errorEl = null;
  }

  update(w, h) {
    place(this.el, 0, 0, w, h);
    this.updateLayers(this.el, this.items, this.node.disp.layout || []);
    const err = this.node.disp.error;
    if (err) {
      if (!this.errorEl) {
        this.errorEl = document.createElement('div');
        this.errorEl.className = 'dsp-error';
        this.errorEl.setAttribute('data-testid', 'kernel-error');
        this.errorEl.setAttribute('data-system-id', this.node.id);
        this.el.append(this.errorEl);
      }
      if (this.errorEl.textContent !== err) this.errorEl.textContent = err;
    } else if (this.errorEl) {
      this.errorEl.remove();
      this.errorEl = null;
    }
  }

  updateLayers(parent, items, layers, winId = null) {
    const seen = new Set();
    let z = 1;
    for (const layer of layers) {
      let key, kind;
      if (layer.group !== undefined && layer.group !== null) { key = 'g:' + layer.group; kind = 'group'; }
      else if (layer.screen !== undefined && layer.screen !== null) { key = 's:' + layer.screen; kind = 'screen'; }
      else { key = 'f:' + layer.id; kind = 'surface'; }
      seen.add(key);
      let item = items.get(key);
      if (kind === 'screen') {
        const child = this.node.children.get(layer.screen);
        if (item && item.view.node !== child) { item.el.remove(); items.delete(key); item = null; }
        if (!child) continue;
        if (!item) {
          const holder = document.createElement('div');
          holder.className = 'dsp-clip';
          const view = new ScreenView(this.display, child);
          holder.append(view.el);
          parent.append(holder);
          item = { el: holder, view };
          items.set(key, item);
        }
        place(item.el, layer.x, layer.y, layer.w, layer.h);
        item.view.update(layer.w, layer.h);
      } else if (kind === 'group') {
        if (!item) {
          const el = document.createElement('div');
          el.className = 'dsp-group';
          parent.append(el);
          item = { el, items: new Map() };
          items.set(key, item);
        }
        const attrs = attrsFor(this.node, layer.attrs);
        attrs['data-testid'] = layer.testid || 'group';
        setAttrs(item.el, attrs);
        item.el.classList.toggle('focused', !!layer.focused);
        place(item.el, layer.x, layer.y, layer.w, layer.h);
        this.updateLayers(item.el, item.items, layer.layers || [], attrs['data-window-id'] || winId);
      } else {
        if (!item) {
          const view = new SurfaceView(this.display, this.node, layer.id);
          view.winId = winId;
          parent.append(view.el);
          item = { el: view.el, view };
          items.set(key, item);
        }
        place(item.el, layer.x, layer.y, layer.w, layer.h);
        item.view.update(layer.w, layer.h);
      }
      if (item.z !== z) { item.z = z; item.el.style.zIndex = z; }
      z++;
    }
    for (const [key, item] of items) if (!seen.has(key)) { item.el.remove(); items.delete(key); }
  }
}

export class Display {
  constructor() {
    this.roots = new Set(); // 挂在根桌面 DOM 上的视图
    this.pending = false;
    this.seq = 1;
    this.epoch = 0;
    this.measure = document.createElement('canvas').getContext('2d');
    this.measureCache = new Map();
    this.renderer = new Renderer3D(() => this.invalidate());
    this.nodes = null;
    window.addEventListener('resize', () => this.invalidate());
  }

  textWidth(s, size, fam) {
    const key = size + '|' + fam + '|' + s;
    let w = this.measureCache.get(key);
    if (w === undefined) {
      this.measure.font = fontOf(size, 400, fam === 1);
      w = this.measure.measureText(s).width;
      if (this.measureCache.size > 20000) this.measureCache.clear();
      this.measureCache.set(key, w);
    }
    return w;
  }

  resourceBytes(res) { return resourceBytes(res); }

  apply(node, msg) {
    const d = node.disp;
    switch (msg.op) {
      case 'layout': d.layout = msg.layers; break;
      case 'surf': d.surfaces[msg.id] = msg.draw; break;
      case 'scene': d.scenes[msg.view] = { res: msg.res, frame: null, v: this.seq++ }; break;
      case 'frame': {
        const e = d.scenes[msg.view];
        if (e) { e.frame = msg.frame; e.v = this.seq++; }
        break;
      }
      case 'drop': {
        const k = msg.view ?? msg.id;
        delete d.surfaces[k];
        delete d.scenes[k];
        break;
      }
      case 'clear': d.layout = []; d.surfaces = {}; d.scenes = {}; d.error = null; break;
      case 'error': d.error = msg.text; break;
      default: return;
    }
    this.schedule();
  }

  invalidate() {
    this.epoch++;
    this.schedule();
  }

  schedule() {
    if (this.pending) return;
    this.pending = true;
    setTimeout(() => this.flush(), 0);
  }

  // 根桌面挂载：view.sync 返回当前应有尺寸
  mountScreen(node, parent, size) {
    const view = new ScreenView(this, node);
    parent.append(view.el);
    const h = { view, size, update: () => { const [w, ht] = size(); view.update(w, ht); }, destroy: () => { view.el.remove(); this.roots.delete(h); } };
    this.roots.add(h);
    this.schedule();
    return h;
  }

  mountSurface(node, id, parent, size, winId = null) {
    const view = new SurfaceView(this, node, id);
    view.winId = winId;
    parent.append(view.el);
    const h = { view, size, update: () => { const [w, ht] = size(); place(view.el, 0, 0, w, ht); view.update(w, ht); }, destroy: () => { view.el.remove(); this.roots.delete(h); } };
    this.roots.add(h);
    this.schedule();
    return h;
  }

  flush() {
    this.pending = false;
    for (const h of this.roots) {
      try { h.update(); } catch (e) { console.error(e); }
    }
    if (this.nodes && ++this.gcTick % 60 === 0) this.collect();
  }

  collect() {
    const live = new Set();
    for (const n of this.nodes.all()) for (const k in n.disp.scenes) live.add(n.disp.scenes[k]);
    this.renderer.collect(live);
  }
}
Display.prototype.gcTick = 0;
