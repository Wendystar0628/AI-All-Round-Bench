// 时间轴：图层列表 + 关键帧轨道 / 曲线视图
import { store } from '../core/store.js';
import { h, clear, icon, menu, numberField, select, toast } from './dom.js';
import * as A from './actions.js';
import { layerGroups, animatedItems, transformItems } from './props.js';
import { hasKeys, isAnimated, findKey, sortKeys } from '../core/anim.js';
import { BLEND_MODES, MATTE_MODES, LAYER_TYPES } from '../core/project.js';
import { rgbToHex, hexToRgb } from '../core/math.js';
import { GraphView, dedupe } from './graph.js';

const ROW = 22, RULER = 24;
const animPaths = (id) => { const L = store.layer(id); return L ? animatedItems(store.comp, L) : []; };

export class Timeline {
  constructor(app) {
    this.app = app;
    this.expanded = new Map();
    this.pxPerSec = 0;
    this.t0 = 0;
    this.scrollY = 0;
    this.snap = true;
    this.view = 'tracks';
    this.drag = null;
    this.graph = new GraphView(this);
    this.sig = '';
    this.updaters = [];
    this.build();
  }
  build() {
    this.timeLabel = h('button', { class: 'tl-time', type: 'button', title: '单击输入时间（秒，或 f帧号）', onclick: () => this.editTime() });
    this.frameLabel = h('span', { class: 'tl-frame' });
    const btn = (ic, title, fn) => h('button', { class: 'icon-btn', type: 'button', title, 'aria-label': title, onclick: fn }, icon(ic));
    this.playBtn = btn('play', '播放／暂停（空格）', () => this.app.togglePlay());
    this.loopBtn = btn('loop', '循环工作区', () => { this.app.loop = !this.app.loop; this.loopBtn.classList.toggle('on', this.app.loop); this.app.restartAudio(); });
    this.muteBtn = btn('speaker', '静音', () => this.app.toggleMute());
    this.snapBtn = h('button', { class: 'chip on', type: 'button', title: '拖动时吸附到帧、播放头、关键帧与图层端点', onclick: () => { this.snap = !this.snap; this.snapBtn.classList.toggle('on', this.snap); } }, '吸附');
    this.zoomInput = h('input', { type: 'range', min: '0', max: '100', value: '0', class: 'tl-zoom', title: '时间缩放', oninput: () => this.setZoomSlider(Number(this.zoomInput.value)) });
    this.graphModeSel = select([['value', '值曲线'], ['speed', '速度曲线']], 'value', (v) => this.graph.toggleMode(v), { class: 'vp-select' });
    this.graphModeSel.style.display = 'none';
    this.bar = h('div', { class: 'tl-bar' },
      this.timeLabel, this.frameLabel,
      h('span', { class: 'tl-sep' }),
      btn('first', '回到开头（Home）', () => store.setTime(0)),
      btn('stepB', '上一帧（PageUp）', () => this.app.step(-1)),
      this.playBtn,
      btn('stepF', '下一帧（PageDown）', () => this.app.step(1)),
      btn('last', '到结尾（End）', () => store.setTime(store.comp.duration)),
      this.loopBtn, this.muteBtn,
      h('span', { class: 'tl-sep' }),
      h('button', { class: 'chip', type: 'button', title: '上一个关键帧（J）', onclick: () => A.jumpKey(-1, animPaths) }, '◂ 关键帧'),
      h('button', { class: 'chip', type: 'button', title: '下一个关键帧（K）', onclick: () => A.jumpKey(1, animPaths) }, '关键帧 ▸'),
      h('button', { class: 'chip', type: 'button', title: '缓动（F9）', onclick: () => A.easeKeys('easy', animPaths) }, '缓动'),
      h('button', { class: 'chip', type: 'button', title: '线性插值', onclick: () => A.easeKeys('linear', animPaths) }, '线性'),
      h('button', { class: 'chip', type: 'button', title: '定格插值', onclick: () => A.easeKeys('hold', animPaths) }, '定格'),
      this.graphModeSel,
      h('span', { class: 'spacer' }),
      this.snapBtn, this.zoomInput,
    );
    this.head = h('div', { class: 'tl-head' },
      h('span', { class: 'col-sw' }, ''), h('span', { class: 'col-name' }, '图层'),
      h('span', { class: 'col-3d', title: '三维图层' }, '3D'), h('span', { class: 'col-mb', title: '运动模糊' }, '模糊'),
      h('span', { class: 'col-blend' }, '模式'), h('span', { class: 'col-parent' }, '父级'));
    this.rowsEl = h('div', { class: 'tl-rows' });
    this.scroller = h('div', { class: 'tl-scroll', onscroll: () => { this.scrollY = this.scroller.scrollTop; this.draw(); } }, this.rowsEl);
    this.left = h('div', { class: 'tl-left' }, this.head, this.scroller);
    this.canvas = h('canvas', { class: 'tl-canvas', tabindex: '0', 'aria-label': '时间轨道' });
    this.right = h('div', { class: 'tl-right' }, this.canvas);
    this.el = h('div', { class: 'timeline' }, this.bar, h('div', { class: 'tl-body' }, this.left, this.right));
    this.ctx = this.canvas.getContext('2d');
    this.canvas.addEventListener('pointerdown', (e) => this.onDown(e));
    this.canvas.addEventListener('pointermove', (e) => this.onMove(e));
    this.canvas.addEventListener('pointerup', (e) => this.onUp(e));
    this.canvas.addEventListener('pointercancel', (e) => this.onUp(e));
    this.canvas.addEventListener('wheel', (e) => this.onWheel(e), { passive: false });
    this.canvas.addEventListener('contextmenu', (e) => this.onContext(e));
    this.canvas.addEventListener('dblclick', (e) => this.onDouble(e));
    new ResizeObserver(() => { this.fitIfNeeded(); this.draw(); }).observe(this.right);
  }
  setView(v) {
    this.view = v;
    this.graphModeSel.style.display = v === 'graph' ? '' : 'none';
    this.draw();
  }
  editTime() {
    const input = h('input', { class: 'tl-time-input', value: store.time.toFixed(2) });
    this.timeLabel.replaceWith(input);
    input.focus(); input.select();
    let done = false;
    const finish = (ok) => {
      if (done) return;
      done = true;
      const v = input.value.trim();
      input.replaceWith(this.timeLabel);
      if (!ok) return;
      if (/^f\s*\d+$/i.test(v)) store.setTime(Number(v.slice(1)) / store.comp.fps);
      else if (isFinite(Number(v))) store.setTime(Number(v));
    };
    input.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') finish(true); if (e.key === 'Escape') finish(false); });
    input.addEventListener('blur', () => finish(true));
  }

  // ---------- 坐标 ----------
  width() { return this.right.clientWidth; }
  timeToX(t) { return 10 + (t - this.t0) * this.pxPerSec; }
  xToTime(x) { return this.t0 + (x - 10) / this.pxPerSec; }
  fitZoom() { return Math.max(4, (this.width() - 24) / store.comp.duration); }
  fitIfNeeded() {
    if (!this.width()) return;
    if (!this.pxPerSec || this.fitted) { this.pxPerSec = this.fitZoom(); this.t0 = 0; this.fitted = true; }
  }
  setZoomSlider(v) {
    const fit = this.fitZoom();
    this.zoomAround(fit * Math.pow(60, v / 100), this.timeToX(store.time));
  }
  zoomAround(px, x) {
    const fit = this.fitZoom();
    const t = this.xToTime(x);
    this.pxPerSec = Math.max(fit, Math.min(fit * 60, px));
    this.t0 = Math.max(0, Math.min(store.comp.duration - (this.width() - 20) / this.pxPerSec, t - (x - 10) / this.pxPerSec));
    this.fitted = this.pxPerSec <= fit * 1.001;
    if (this.fitted) this.t0 = 0;
    this.zoomInput.value = String(Math.round((Math.log(this.pxPerSec / fit) / Math.log(60)) * 100));
    this.draw();
  }

  // ---------- 行 ----------
  rows() {
    const comp = store.comp, out = [];
    comp.layers.forEach((L, i) => {
      out.push({ type: 'layer', L, i });
      const mode = this.expanded.get(L.id);
      if (!mode) return;
      if (mode === 'all') {
        for (const g of layerGroups(comp, L)) {
          if (!g.items.length) continue;
          out.push({ type: 'group', L, title: g.title });
          for (const item of g.items) out.push({ type: 'prop', L, item });
        }
        return;
      }
      let items;
      if (mode === 'anim') items = animatedItems(comp, L);
      else {
        const want = { P: ['transform.position'], S: ['transform.scale'], R: ['transform.rotation', 'transform.xRotation', 'transform.yRotation'], T: ['transform.opacity'], A: ['transform.anchorPoint'] }[mode];
        items = transformItems(L).filter((t) => want.includes(t.path));
      }
      if (!items.length) out.push({ type: 'note', L, text: mode === 'anim' ? '没有带动画的属性（再按 U 显示全部属性）' : '该图层没有此属性' });
      for (const item of items) out.push({ type: 'prop', L, item });
    });
    return out;
  }
  toggleExpand(id, mode) {
    const cur = this.expanded.get(id);
    if (cur === mode) this.expanded.delete(id);
    else this.expanded.set(id, mode);
    this.refresh();
  }
  cycleU() {
    const ids = store.selection.length ? store.selection : store.comp.layers.map((l) => l.id);
    const cur = this.expanded.get(ids[0]);
    const next = cur === 'anim' ? 'all' : cur === 'all' ? null : 'anim';
    for (const id of ids) { if (next) this.expanded.set(id, next); else this.expanded.delete(id); }
    this.refresh();
  }
  showProp(mode) {
    const ids = store.selection;
    if (!ids.length) return;
    const same = ids.every((id) => this.expanded.get(id) === mode);
    for (const id of ids) { if (same) this.expanded.delete(id); else this.expanded.set(id, mode); }
    this.refresh();
  }
  reveal(id) {
    const i = this.rows().findIndex((r) => r.type === 'layer' && r.L.id === id);
    if (i < 0) return;
    const y = i * ROW;
    if (y < this.scroller.scrollTop || y > this.scroller.scrollTop + this.scroller.clientHeight - ROW) this.scroller.scrollTop = Math.max(0, y - ROW * 2);
  }

  signature(rows) {
    const comp = store.comp;
    let s = `${comp.id}|${store.selection.join(',')}|${store.focusProps.map((f) => f.o + f.p).join(',')}|${comp.layers.length}`;
    for (const r of rows) {
      if (r.type === 'layer') { const L = r.L; s += `;${L.id},${L.name},${+L.visible}${+L.solo}${+L.locked}${+L.threeD}${+L.motionBlur},${L.blend},${L.parent},${L.matte?.layer}${L.matte?.mode},${this.expanded.get(L.id) || ''}`; }
      else if (r.type === 'prop') { const p = store.prop(r.L.id, r.item.path); s += `;${r.item.path},${+hasKeys(p)}${+isAnimated(p)}`; }
      else s += `;${r.type}${r.title || ''}`;
    }
    return s;
  }
  refresh(force = false) {
    this.fitIfNeeded();
    const rows = this.rows();
    this.cacheRows = rows;
    const sig = this.signature(rows);
    if (force || sig !== this.sig) {
      // 正在左栏里拖动数值时不重建，避免打断
      if (!this.scrubbing) { this.sig = sig; this.buildRows(rows); }
    }
    this.updateValues();
    this.draw();
  }
  buildRows(rows) {
    const comp = store.comp;
    const st = this.scroller.scrollTop;
    clear(this.rowsEl);
    this.updaters = [];
    for (const r of rows) {
      if (r.type === 'layer') this.rowsEl.append(this.layerRow(r));
      else if (r.type === 'prop') this.rowsEl.append(this.propRow(r));
      else this.rowsEl.append(h('div', { class: `tl-row ${r.type === 'group' ? 'group' : 'note'}` }, r.title || r.text));
    }
    if (!comp.layers.length) this.rowsEl.append(h('div', { class: 'tl-empty' }, '空合成：用顶部工具绘制，或从左侧面板添加图层'));
    this.rowsEl.append(h('div', { class: 'tl-row tail' }));
    this.scroller.scrollTop = st;
  }
  layerRow({ L, i }) {
    const comp = store.comp;
    const sel = store.selection.includes(L.id);
    const flag = (key, ic, title, onIcon) => h('button', { class: `flag${L[key] ? ' on' : ''}`, type: 'button', title, 'aria-label': title, onclick: (e) => { e.stopPropagation(); store.commit(title, () => { store.layer(L.id)[key] = !store.layer(L.id)[key]; }); this.app.refresh(); } }, L[key] || !onIcon ? icon(ic, 12) : onIcon);
    const visual = !['camera', 'light', 'null', 'field', 'audio'].includes(L.type);
    const parents = [['', '无'], ...comp.layers.filter((x) => x.id !== L.id && x.type !== 'audio').map((x) => [x.id, x.name])];
    const name = h('span', { class: 'lname', title: `${L.name}（${LAYER_TYPES[L.type].name}）· 双击重命名，拖动排序` }, L.name);
    name.addEventListener('dblclick', (e) => { e.stopPropagation(); this.rename(name, L.id); });
    const marks = [];
    if (L.matte) marks.push(h('span', { class: 'mark', title: `遮罩：${comp.layers.find((x) => x.id === L.matte.layer)?.name}` }, '▣'));
    if (L.effects.length) marks.push(h('span', { class: 'mark', title: '含效果' }, 'fx'));
    if (L.masks.length) marks.push(h('span', { class: 'mark', title: '含蒙版' }, '◐'));
    const row = h('div', { class: `tl-row layer${sel ? ' sel' : ''}`, 'data-id': L.id },
      h('button', { class: `twirl${this.expanded.has(L.id) ? ' open' : ''}`, type: 'button', title: '展开属性（U）', 'aria-label': '展开属性', onclick: (e) => { e.stopPropagation(); if (this.expanded.has(L.id)) this.expanded.delete(L.id); else this.expanded.set(L.id, animatedItems(comp, L).length ? 'anim' : 'all'); this.refresh(); } }, '▸'),
      flag('visible', 'eye', L.type === 'audio' ? '静音开关' : '显示开关'),
      flag('solo', 'dots', '独奏'),
      flag('locked', 'lock', '锁定'),
      h('span', { class: 'swatch', style: `background:${L.label}` }),
      h('span', { class: 'idx' }, i + 1),
      h('span', { class: 'lcell' }, name, ...marks),
      visual && L.type !== 'adjustment' && L.type !== 'geo' && L.type !== 'particles'
        ? h('button', { class: `flag col-3d${L.threeD ? ' on' : ''}`, type: 'button', title: '三维图层开关', onclick: (e) => { e.stopPropagation(); store.commit('三维开关', () => { const x = store.layer(L.id); x.threeD = !x.threeD; }); this.app.refresh(); } }, icon('cube', 12))
        : h('span', { class: 'flag col-3d ghost' }, L.threeD ? icon('cube', 12) : ''),
      visual ? h('button', { class: `flag col-mb${L.motionBlur ? ' on' : ''}`, type: 'button', title: '运动模糊开关', onclick: (e) => { e.stopPropagation(); store.commit('运动模糊开关', () => { const x = store.layer(L.id); x.motionBlur = !x.motionBlur; }); this.app.refresh(); } }, icon('blur', 12)) : h('span', { class: 'flag col-mb ghost' }),
      visual && L.type !== 'adjustment' ? select(BLEND_MODES, L.blend, (v) => { store.commit('混合模式', () => { store.layer(L.id).blend = v; }); this.app.refresh(); }, { class: 'col-blend', title: '混合模式' }) : h('span', { class: 'col-blend ghost' }),
      L.type !== 'audio' ? select(parents, L.parent || '', (v) => { A.setParent(store.selection.includes(L.id) && store.selection.length > 1 ? store.selection.filter((x) => x !== v) : [L.id], v || null); this.app.refresh(); }, { class: 'col-parent', title: '父级（设置或解除时保持当前画面）' }) : h('span', { class: 'col-parent ghost' }),
    );
    row.addEventListener('pointerdown', (e) => this.rowDown(e, row, L));
    row.addEventListener('contextmenu', (e) => { e.preventDefault(); if (!store.selection.includes(L.id)) store.select(L.id); this.app.layerContextMenu(e.clientX, e.clientY); });
    return row;
  }
  rowDown(e, row, L) {
    if (e.button !== 0 || e.target.closest('button,select,input')) return;
    if (e.shiftKey) {
      const ids = store.comp.layers.map((l) => l.id);
      const a = ids.indexOf(store.selection[store.selection.length - 1]), b = ids.indexOf(L.id);
      if (a >= 0) store.select(ids.slice(Math.min(a, b), Math.max(a, b) + 1), { add: true });
      else store.select(L.id);
      return;
    }
    if (e.ctrlKey || e.metaKey) { store.select(L.id, { toggle: true }); return; }
    if (!store.selection.includes(L.id)) store.select(L.id);
    // 拖动排序
    const y0 = e.clientY;
    let line = null, target = null;
    const move = (ev) => {
      if (Math.abs(ev.clientY - y0) < 6 && !line) return;
      if (!line) { line = h('div', { class: 'drop-line' }); this.rowsEl.append(line); }
      const rows = [...this.rowsEl.querySelectorAll('.tl-row.layer')];
      target = store.comp.layers.length;
      let y = rows.length ? rows[rows.length - 1].offsetTop + ROW : 0;
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i].getBoundingClientRect();
        if (ev.clientY < r.top + r.height / 2) { target = i; y = rows[i].offsetTop; break; }
      }
      line.style.top = `${y - 1}px`;
    };
    const up = () => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      if (line) { line.remove(); if (target !== null) A.moveLayerTo(L.id, target); this.app.refresh(); }
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
  }
  rename(el, id) {
    const L = store.layer(id);
    const input = h('input', { class: 'rename', value: L.name });
    el.replaceWith(input);
    input.focus(); input.select();
    let done = false;
    const finish = (ok) => {
      if (done) return;
      done = true;
      const v = input.value.trim();
      if (ok && v && v !== L.name) this.app.renameLayer(id, v);
      this.refresh(true);
    };
    input.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') finish(true); if (e.key === 'Escape') finish(false); });
    input.addEventListener('blur', () => finish(true));
  }
  propRow({ L, item }) {
    const o = L.id, p = item.path;
    const prop = store.prop(o, p);
    const animated = hasKeys(prop);
    const focused = store.focusProps.some((f) => f.o === o && f.p === p);
    const values = h('span', { class: 'pvals' });
    const v0 = store.scene.value(store.comp, o, p, store.time);
    const fields = [];
    const scrub = {
      onBegin: () => { this.scrubbing = true; store.begin(`修改 ${item.label}`); },
      onEnd: () => { this.scrubbing = false; store.end(); this.app.refresh(); },
    };
    if (prop.k === 'num') {
      const f = numberField({ value: v0, step: item.step || 1, min: item.min, max: item.max, unit: item.unit || '', ...scrub, onInput: (v) => { store.writeProp(store.prop(o, p), v); store.touch('value'); } });
      fields.push([f, (v) => f.set(v)]);
    } else if (prop.k === 'vec2' || prop.k === 'vec3') {
      const dims = item.dims || v0.length;
      for (let d = 0; d < dims; d++) {
        const f = numberField({ value: v0[d], step: item.step || 1, unit: item.unit || '', ...scrub, onInput: (v) => { const cur = store.value(o, p).slice(); cur[d] = v; store.writeProp(store.prop(o, p), cur); store.touch('value'); } });
        fields.push([f, (val) => f.set(val[d])]);
      }
    } else if (prop.k === 'color') {
      const c = h('input', { type: 'color', class: 'pcolor', value: rgbToHex(v0) });
      c.addEventListener('input', () => { this.scrubbing = true; store.begin(`修改 ${item.label}`); store.writeProp(store.prop(o, p), hexToRgb(c.value)); store.touch('value'); });
      c.addEventListener('change', () => { this.scrubbing = false; store.end(); this.app.refresh(); });
      fields.push([c, (v) => { c.value = rgbToHex(v); }]);
    } else {
      const span = h('span', { class: 'ptext' }, prop.k === 'path' ? '路径' : String(v0));
      fields.push([span, (v) => { if (prop.k !== 'path') span.textContent = String(v); }]);
    }
    for (const [f] of fields) values.append(f);
    const stopwatch = h('button', { class: `flag stopwatch${animated ? ' on' : ''}`, type: 'button', title: '关键帧开关', 'aria-label': `${item.label} 关键帧开关`, onclick: () => { A.toggleStopwatch(o, p); this.app.refresh(); } }, icon('stopwatch', 12));
    const keyBtn = h('button', { class: 'knav', type: 'button', title: '在当前时刻添加或删除关键帧', onclick: () => { A.addKeyNow(o, p); this.app.refresh(); } }, '◆');
    const jump = (dir) => {
      const keys = store.prop(o, p)?.keys || [];
      const t = store.time;
      const k = dir < 0 ? [...keys].reverse().find((x) => x.t < t - 1e-4) : keys.find((x) => x.t > t + 1e-4);
      if (k) store.setTime(k.t);
    };
    const nav = h('span', { class: 'pnav' }, animated ? [h('button', { class: 'knav', type: 'button', title: '上一关键帧', onclick: () => jump(-1) }, '◂'), keyBtn, h('button', { class: 'knav', type: 'button', title: '下一关键帧', onclick: () => jump(1) }, '▸')] : keyBtn);
    const label = h('button', { class: `plabel${focused ? ' focus' : ''}${prop.expr && prop.exprOn !== false ? ' expr' : ''}`, type: 'button', title: '单击在曲线视图中显示（Ctrl 多选）', onclick: (e) => this.focusProp(o, p, e.ctrlKey || e.metaKey) }, item.group ? `${item.group} · ${item.label}` : item.label);
    const row = h('div', { class: 'tl-row prop', title: '' }, stopwatch, label, values, nav);
    this.updaters.push(() => {
      const v = store.scene.value(store.comp, o, p, store.time);
      if (v !== undefined) for (const [, set] of fields) set(v);
      const pr = store.prop(o, p);
      keyBtn.classList.toggle('on', !!(pr && findKey(pr, store.frameTime())));
      const err = store.scene.errorOf(store.compId, o, p);
      row.classList.toggle('error', !!err);
      row.title = err || '';
    });
    return row;
  }
  focusProp(o, p, multi) {
    if (!store.selection.includes(o)) store.select(o);
    const i = store.focusProps.findIndex((f) => f.o === o && f.p === p);
    if (multi) { if (i >= 0) store.focusProps.splice(i, 1); else store.focusProps.push({ o, p }); }
    else store.focusProps = i >= 0 && store.focusProps.length === 1 ? [] : [{ o, p }];
    this.refresh();
    this.app.refresh();
  }
  updateValues() {
    for (const u of this.updaters) u();
    const t = store.time, fps = store.comp.fps;
    const f = Math.round(t * fps);
    const s = Math.floor(f / fps);
    this.timeLabel.textContent = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}:${String(f % fps).padStart(2, '0')}`;
    this.frameLabel.textContent = `第 ${f} 帧 · ${t.toFixed(2)} s`;
    this.playBtn.replaceChildren(icon(store.playing ? 'pause' : 'play'));
    this.playBtn.classList.toggle('on', store.playing);
  }

  // ---------- 绘制 ----------
  draw() {
    const W = this.width(), H = this.right.clientHeight;
    if (!W || !H) return;
    this.fitIfNeeded();
    const dpr = window.devicePixelRatio || 1;
    const cv = this.canvas;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.width = `${W}px`; cv.style.height = `${H}px`; }
    const c = this.ctx;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.fillStyle = '#17171b'; c.fillRect(0, 0, W, H);
    if (this.view === 'graph') this.graph.draw(c, W, H);
    else this.drawTracks(c, W, H);
    this.drawRuler(c, W, H);
    if (this.drag?.box) {
      const [a, b] = this.drag.box;
      c.fillStyle = 'rgba(255,122,43,0.12)'; c.strokeStyle = '#ff7a2b';
      c.fillRect(a[0], a[1], b[0] - a[0], b[1] - a[1]); c.strokeRect(a[0] + 0.5, a[1] + 0.5, b[0] - a[0], b[1] - a[1]);
    }
  }
  drawRuler(c, W, H) {
    const comp = store.comp;
    c.fillStyle = '#202025'; c.fillRect(0, 0, W, RULER);
    const steps = [1 / comp.fps, 5 / comp.fps, 10 / comp.fps, 0.5, 1, 2, 5, 10, 30, 60];
    const minor = steps.find((s) => s * this.pxPerSec >= 7) || 60;
    const major = steps.find((s) => s * this.pxPerSec >= 56) || 60;
    c.strokeStyle = 'rgba(255,255,255,0.22)'; c.fillStyle = '#9b968f'; c.font = '10px sans-serif'; c.lineWidth = 1;
    const a = Math.floor(this.t0 / minor) * minor, b = this.xToTime(W);
    c.beginPath();
    for (let t = a; t <= b && t <= comp.duration + 1e-6; t += minor) {
      const x = Math.round(this.timeToX(t)) + 0.5;
      const isMajor = Math.abs(t / major - Math.round(t / major)) < 1e-4;
      c.moveTo(x, RULER); c.lineTo(x, RULER - (isMajor ? 8 : 4));
      if (isMajor) c.fillText(major < 1 ? `${Math.floor(t + 1e-6)}:${String(Math.round((t % 1) * comp.fps) % comp.fps).padStart(2, '0')}` : `${Math.round(t)}s`, x + 2, 15);
    }
    c.stroke();
    // 工作区
    const wx0 = this.timeToX(comp.workStart), wx1 = this.timeToX(comp.workEnd);
    c.fillStyle = 'rgba(79,179,191,0.45)'; c.fillRect(wx0, 0, wx1 - wx0, 5);
    c.fillStyle = '#4fb3bf'; c.fillRect(wx0 - 2, 0, 4, 9); c.fillRect(wx1 - 2, 0, 4, 9);
    // 超出时长区域
    const end = this.timeToX(comp.duration);
    if (end < W) { c.fillStyle = 'rgba(0,0,0,0.45)'; c.fillRect(end, RULER, W - end, H - RULER); }
    // 播放头
    const x = Math.round(this.timeToX(store.time)) + 0.5;
    c.strokeStyle = '#ff7a2b'; c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke();
    c.fillStyle = '#ff7a2b'; c.beginPath(); c.moveTo(x - 6, 6); c.lineTo(x + 6, 6); c.lineTo(x + 6, 13); c.lineTo(x, 19); c.lineTo(x - 6, 13); c.closePath(); c.fill();
    // 缓存音频指示
    if (this.app.audioReady) { c.fillStyle = 'rgba(127,183,126,0.55)'; c.fillRect(this.timeToX(0), RULER - 2, this.timeToX(comp.duration) - this.timeToX(0), 2); }
  }
  rowY(i) { return RULER + i * ROW - this.scrollY; }
  drawTracks(c, W, H) {
    const rows = this.cacheRows || (this.cacheRows = this.rows());
    const comp = store.comp;
    const selKeys = new Set(store.selectedKeys.map((k) => `${k.o}|${k.p}|${k.id}`));
    this.keyHits = [];
    this.barHits = [];
    for (let i = 0; i < rows.length; i++) {
      const y = this.rowY(i);
      if (y + ROW < RULER || y > H) continue;
      const r = rows[i];
      const L = r.L;
      const sel = store.selection.includes(L.id);
      c.fillStyle = r.type === 'layer' ? (sel ? '#2a2521' : i % 2 ? '#1a1a1e' : '#1d1d21') : '#161619';
      c.fillRect(0, y, W, ROW - 1);
      if (r.type === 'layer') {
        const x0 = this.timeToX(L.inPoint), x1 = this.timeToX(Math.min(L.outPoint, comp.duration));
        c.fillStyle = hexA(L.label, L.visible ? (sel ? 0.62 : 0.4) : 0.16);
        c.fillRect(x0, y + 3, x1 - x0, ROW - 7);
        c.fillStyle = hexA(L.label, 0.95);
        c.fillRect(x0, y + 3, 2, ROW - 7); c.fillRect(x1 - 2, y + 3, 2, ROW - 7);
        if (L.type === 'audio') this.drawNotes(c, L, y);
        this.barHits.push({ i, x0, x1, y, id: L.id });
        if (!this.expanded.has(L.id)) {
          const times = new Set();
          for (const it of animatedItems(comp, L)) for (const k of store.prop(L.id, it.path)?.keys || []) times.add(Math.round(k.t * comp.fps) / comp.fps);
          c.fillStyle = 'rgba(255,255,255,0.75)';
          for (const t of times) { const x = this.timeToX(t); c.fillRect(x - 1.5, y + ROW / 2 - 2.5, 3, 3); }
        }
        c.save(); c.beginPath(); c.rect(x0 + 4, y, Math.max(0, x1 - x0 - 8), ROW); c.clip();
        c.fillStyle = 'rgba(255,255,255,0.85)'; c.font = '11px "Noto Sans SC UI", sans-serif';
        c.fillText(L.name, Math.max(x0 + 6, 6), y + 15);
        c.restore();
      } else if (r.type === 'prop') {
        const prop = store.prop(L.id, r.item.path);
        if (!prop) continue;
        if (prop.expr && prop.exprOn !== false) { c.fillStyle = 'rgba(214,120,184,0.12)'; c.fillRect(this.timeToX(L.inPoint), y + 2, this.timeToX(L.outPoint) - this.timeToX(L.inPoint), ROW - 5); }
        const keys = prop.keys || [];
        if (keys.length > 1) { c.strokeStyle = 'rgba(255,255,255,0.16)'; c.beginPath(); c.moveTo(this.timeToX(keys[0].t), y + ROW / 2); c.lineTo(this.timeToX(keys[keys.length - 1].t), y + ROW / 2); c.stroke(); }
        for (const k of keys) {
          const x = this.timeToX(k.t), cy = y + ROW / 2;
          if (x < -10 || x > W + 10) continue;
          const on = selKeys.has(`${L.id}|${r.item.path}|${k.id}`);
          drawKey(c, x, cy, k, on);
          this.keyHits.push({ x, y: cy, o: L.id, p: r.item.path, id: k.id, row: i });
        }
      }
    }
  }
  drawNotes(c, L, y) {
    const notes = String(L.audio.notes).split(/[\s,;]+/).map((s) => parseFloat(s)).filter(isFinite);
    c.fillStyle = 'rgba(255,255,255,0.8)';
    for (const n of notes) { const t = L.inPoint + n; if (t < L.outPoint) c.fillRect(this.timeToX(t), y + 5, 2, ROW - 11); }
  }

  // ---------- 交互 ----------
  pos(e) { const r = this.canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top, shift: e.shiftKey, alt: e.altKey, ctrl: e.ctrlKey || e.metaKey }; }
  snapTime(t, exclude = new Set(), strong = false) {
    const comp = store.comp;
    let out = Math.round(t * comp.fps) / comp.fps;
    if (!this.snap && !strong) return out;
    const cands = [store.time, 0, comp.duration, comp.workStart, comp.workEnd];
    for (const L of comp.layers) { if (!exclude.has(`L${L.id}`)) cands.push(L.inPoint, L.outPoint); }
    for (const k of this.keyHits || []) if (!exclude.has(k.id)) { const pr = store.prop(k.o, k.p); const key = pr?.keys?.find((x) => x.id === k.id); if (key) cands.push(key.t); }
    let best = 7 / this.pxPerSec;
    for (const x of cands) if (Math.abs(x - t) < best) { best = Math.abs(x - t); out = x; }
    return out;
  }
  onDown(e) {
    if (e.button !== 0 && e.button !== 1) return;
    this.canvas.focus({ preventScroll: true });
    const p = this.pos(e);
    const comp = store.comp;
    let drag = null;
    if (e.button === 1) { const t0 = this.t0; drag = { move: (q) => { this.t0 = Math.max(0, t0 - (q.x - p.x) / this.pxPerSec); this.fitted = false; } }; }
    else if (p.y < RULER) {
      const wx0 = this.timeToX(comp.workStart), wx1 = this.timeToX(comp.workEnd);
      if (p.y < 10 && (Math.abs(p.x - wx0) < 6 || Math.abs(p.x - wx1) < 6)) {
        const side = Math.abs(p.x - wx0) < 6 ? 'workStart' : 'workEnd';
        store.begin('设置工作区');
        drag = {
          move: (q) => {
            let t = this.snapTime(this.xToTime(q.x));
            t = side === 'workStart' ? Math.max(0, Math.min(t, comp.workEnd - 1 / comp.fps)) : Math.min(comp.duration, Math.max(t, comp.workStart + 1 / comp.fps));
            store.comp[side] = t; store.touch('value'); this.app.restartAudio();
          },
          up: () => store.end(),
        };
      } else {
        const scrub = (q) => store.setTime(this.snapTime(this.xToTime(q.x), new Set(), q.shift), { snap: true });
        if (store.playing) this.app.pause();
        scrub(p);
        drag = { move: scrub };
      }
    } else if (this.view === 'graph') drag = this.graph.down(p);
    else drag = this.trackDown(p);
    if (!drag) { this.draw(); return; }
    this.drag = drag;
    this.canvas.setPointerCapture(e.pointerId);
    e.preventDefault();
    this.draw();
  }
  trackDown(p) {
    const key = this.keyAt(p);
    if (key) return this.keyDrag(key, p);
    const bar = (this.barHits || []).find((b) => p.y >= b.y && p.y < b.y + ROW && p.x >= b.x0 - 4 && p.x <= b.x1 + 4);
    if (bar) {
      const L = store.layer(bar.id);
      if (p.ctrl || p.shift) { store.select(bar.id, { toggle: true }); return null; }
      if (!store.selection.includes(bar.id)) store.select(bar.id);
      if (L.locked) return null;
      const edge = Math.abs(p.x - bar.x0) < 6 ? 'in' : Math.abs(p.x - bar.x1) < 6 ? 'out' : 'move';
      return this.barDrag(edge, p, bar.id);
    }
    // 框选
    const start = [p.x, p.y];
    const drag = {
      box: null,
      move: (q) => { drag.box = [start, [q.x, q.y]]; },
      up: (q) => {
        if (!drag.box) { if (!p.shift) { store.selectedKeys = []; store.emit('selection'); } return; }
        const x0 = Math.min(start[0], q.x), x1 = Math.max(start[0], q.x), y0 = Math.min(start[1], q.y), y1 = Math.max(start[1], q.y);
        const keys = p.shift ? store.selectedKeys.slice() : [];
        for (const k of this.keyHits) if (k.x >= x0 && k.x <= x1 && k.y >= y0 && k.y <= y1 && !keys.some((s) => s.id === k.id && s.p === k.p && s.o === k.o)) keys.push({ o: k.o, p: k.p, id: k.id });
        store.selectedKeys = keys;
        const owners = [...new Set(keys.map((k) => k.o))];
        if (owners.length && owners.some((o) => !store.selection.includes(o))) store.selection = owners;
        store.emit('selection');
      },
    };
    return drag;
  }
  keyAt(p) {
    return (this.keyHits || []).find((k) => Math.abs(k.x - p.x) <= 6 && Math.abs(k.y - p.y) <= 8) || null;
  }
  keyDrag(hit, p) {
    const same = (s) => s.id === hit.id && s.o === hit.o && s.p === hit.p;
    const has = store.selectedKeys.some(same);
    if (p.shift || p.ctrl) {
      store.selectedKeys = has ? store.selectedKeys.filter((s) => !same(s)) : [...store.selectedKeys, { o: hit.o, p: hit.p, id: hit.id }];
      if (has) { store.emit('selection'); return null; }
    } else if (!has) store.selectedKeys = [{ o: hit.o, p: hit.p, id: hit.id }];
    if (!store.selection.includes(hit.o)) store.selection = [hit.o];
    store.emit('selection');
    const fps = store.comp.fps;
    const sel = store.selectedKeys.map((s) => { const k = store.prop(s.o, s.p)?.keys?.find((x) => x.id === s.id); return k && { s, t: k.t, ei: JSON.parse(JSON.stringify(k.ei)), eo: JSON.parse(JSON.stringify(k.eo)) }; }).filter(Boolean);
    const grabbed = sel.find((r) => same(r.s));
    const times = sel.map((r) => r.t);
    const lo = Math.min(...times), hi = Math.max(...times);
    const stretch = p.alt && hi - lo > 1e-4 && (Math.abs(grabbed.t - lo) < 1e-4 || Math.abs(grabbed.t - hi) < 1e-4);
    const anchor = Math.abs(grabbed.t - hi) < 1e-4 ? lo : hi;
    let started = false;
    const exclude = new Set(sel.map((r) => r.s.id));
    return {
      move: (q) => {
        if (!started) { if (Math.abs(q.x - p.x) < 3) return; started = true; store.begin(stretch ? '拉伸关键帧' : '移动关键帧'); }
        const target = this.snapTime(grabbed.t + (q.x - p.x) / this.pxPerSec, exclude, q.shift);
        let dt = target - grabbed.t;
        const factor = stretch ? Math.max(0.02, (target - anchor) / (grabbed.t - anchor)) : 1;
        if (!stretch) dt = Math.max(dt, -lo);
        const touched = new Set();
        for (const r of sel) {
          const prop = store.prop(r.s.o, r.s.p);
          const k = prop.keys.find((x) => x.id === r.s.id);
          if (stretch) {
            k.t = Math.max(0, Math.round((anchor + (r.t - anchor) * factor) * fps) / fps);
            const scaleS = (e) => ({ ...e, s: Array.isArray(e.s) ? e.s.map((v) => v / factor) : e.s / factor });
            k.ei = scaleS(r.ei); k.eo = scaleS(r.eo);
          } else k.t = r.t + dt;
          touched.add(prop);
        }
        touched.forEach(sortKeys);
        store.touch('value');
      },
      up: () => {
        if (!started) { if (!(p.shift || p.ctrl) && has) { store.selectedKeys = [{ o: hit.o, p: hit.p, id: hit.id }]; store.emit('selection'); } return; }
        for (const r of sel) dedupe(store.prop(r.s.o, r.s.p), sel.map((x) => x.s.id));
        store.end();
      },
    };
  }
  barDrag(edge, p, id) {
    const comp = store.comp, frame = 1 / comp.fps;
    const ids = edge === 'move' ? store.selection.filter((x) => !store.layer(x)?.locked) : [id];
    const orig = new Map(ids.map((x) => { const L = store.layer(x); return [x, { in: L.inPoint, out: L.outPoint, start: L.startTime, json: JSON.stringify(L) }]; }));
    const exclude = new Set(ids.map((x) => `L${x}`));
    let started = false;
    const o0 = orig.get(id);
    return {
      move: (q) => {
        if (!started) { if (Math.abs(q.x - p.x) < 3) return; started = true; store.begin(edge === 'move' ? '移动图层时间' : '裁剪图层'); }
        const dx = (q.x - p.x) / this.pxPerSec;
        if (edge === 'in') { const L = store.layer(id); L.inPoint = Math.max(0, Math.min(this.snapTime(o0.in + dx, exclude, q.shift), L.outPoint - frame)); }
        else if (edge === 'out') { const L = store.layer(id); L.outPoint = Math.max(L.inPoint + frame, Math.min(this.snapTime(o0.out + dx, exclude, q.shift), comp.duration)); }
        else {
          let dt = this.snapTime(o0.in + dx, exclude, q.shift) - o0.in;
          if (q.shift) { const dtOut = this.snapTime(o0.out + dx, exclude, true) - o0.out; if (Math.abs(dtOut - dx) < Math.abs(dt - dx)) dt = dtOut; }
          for (const x of ids) {
            const o = orig.get(x);
            const L = store.layer(x);
            // 从原始副本恢复后整体平移（关键帧随图层移动）
            const fresh = JSON.parse(o.json);
            Object.assign(L, fresh);
            L.inPoint = o.in + dt; L.outPoint = o.out + dt; L.startTime = o.start + dt;
            A.shiftLayerKeys(L, dt);
          }
        }
        store.touch('value');
      },
      up: () => { if (started) { store.end(); this.app.restartAudio(); } },
    };
  }
  onMove(e) {
    const p = this.pos(e);
    if (this.drag) { this.drag.move?.(p); this.draw(); return; }
    let cur = 'default';
    if (p.y < RULER) cur = 'col-resize';
    else if (this.view === 'graph') cur = this.graph.hitAt(p.x, p.y) ? 'pointer' : 'default';
    else if (this.keyAt(p)) cur = 'pointer';
    else {
      const bar = (this.barHits || []).find((b) => p.y >= b.y && p.y < b.y + ROW && p.x >= b.x0 - 4 && p.x <= b.x1 + 4);
      if (bar) cur = Math.abs(p.x - bar.x0) < 6 || Math.abs(p.x - bar.x1) < 6 ? 'ew-resize' : 'grab';
    }
    this.canvas.style.cursor = cur;
  }
  onUp(e) {
    if (!this.drag) return;
    const d = this.drag;
    this.drag = null;
    d.up?.(this.pos(e));
    this.app.refresh();
  }
  onWheel(e) {
    e.preventDefault();
    const p = this.pos(e);
    if (e.ctrlKey || e.altKey || p.y < RULER) this.zoomAround(this.pxPerSec * (e.deltaY > 0 ? 1 / 1.2 : 1.2), p.x);
    else if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
      const d = e.shiftKey ? e.deltaY : e.deltaX;
      this.t0 = Math.max(0, Math.min(Math.max(0, store.comp.duration - (this.width() - 20) / this.pxPerSec), this.t0 + d / this.pxPerSec));
      this.draw();
    } else this.scroller.scrollTop += e.deltaY;
  }
  onDouble(e) {
    const p = this.pos(e);
    if (p.y < RULER) { const c = store.comp; store.commit('重置工作区', () => { store.comp.workStart = 0; store.comp.workEnd = c.duration; }); this.app.refresh(); return; }
    if (this.view === 'graph') return;
    const key = this.keyAt(p);
    if (key) { const k = store.prop(key.o, key.p).keys.find((x) => x.id === key.id); store.setTime(k.t); return; }
    const rows = this.cacheRows || [];
    const i = Math.floor((p.y - RULER + this.scrollY) / ROW);
    const r = rows[i];
    if (r && r.type === 'layer' && r.L.type === 'precomp') store.openComp(r.L.precomp.compId);
    else if (r && r.type === 'prop' && hasKeys(store.prop(r.L.id, r.item.path))) return;
    else if (r && r.type === 'prop') { toast('先点击秒表开启关键帧'); }
  }
  keyMenu(x, y) {
    const hasSel = store.selectedKeys.length > 0;
    const spatial = A.selectedKeyRecords().some((r) => r.prop.spatial);
    menu(x, y, [
      { header: `关键帧（${store.selectedKeys.length}）` },
      { label: '缓动', key: 'F9', disabled: !hasSel, action: () => A.easeKeys('easy', animPaths) },
      { label: '缓入', key: 'Shift+F9', disabled: !hasSel, action: () => A.easeKeys('in', animPaths) },
      { label: '缓出', key: 'Ctrl+Shift+F9', disabled: !hasSel, action: () => A.easeKeys('out', animPaths) },
      { label: '线性', disabled: !hasSel, action: () => A.easeKeys('linear', animPaths) },
      { label: '贝塞尔（保持形状）', disabled: !hasSel, action: () => A.easeKeys('bezier', animPaths) },
      { label: '定格', disabled: !hasSel, action: () => A.easeKeys('hold', animPaths) },
      spatial && { label: '空间插值', sub: [['auto', '自动平滑曲线'], ['linear', '直线'], ['smooth', '平滑手柄'], ['corner', '独立手柄（转角）']].map(([m, label]) => ({ label, action: () => A.setSpatialMode(m) })) },
      '-',
      { label: '复制', key: 'Ctrl+C', disabled: !hasSel, action: () => A.copyKeys() },
      { label: '在当前时间粘贴', key: 'Ctrl+V', action: () => { A.pasteKeys(); this.app.refresh(); } },
      { label: '删除', key: 'Delete', disabled: !hasSel, action: () => { A.deleteKeys(); this.app.refresh(); } },
      '-',
      this.view === 'tracks' ? { label: '在曲线视图中编辑', action: () => { store.focusProps = [...new Map(store.selectedKeys.map((k) => [`${k.o}|${k.p}`, { o: k.o, p: k.p }])).values()]; this.app.showTab('graph'); } } : { label: '返回时间轨道', action: () => this.app.showTab('timeline') },
    ]);
  }
  onContext(e) {
    e.preventDefault();
    const p = this.pos(e);
    if (this.view === 'graph') {
      const hit = this.graph.hitAt(p.x, p.y);
      if (hit) { const ref = { o: hit.e.o, p: hit.e.p, id: hit.id }; if (!store.selectedKeys.some((k) => k.id === ref.id && k.p === ref.p)) { store.selectedKeys = [ref]; store.emit('selection'); } }
      this.keyMenu(e.clientX, e.clientY);
      return;
    }
    const key = this.keyAt(p);
    if (key) {
      if (!store.selectedKeys.some((k) => k.id === key.id && k.p === key.p)) { store.selectedKeys = [{ o: key.o, p: key.p, id: key.id }]; store.emit('selection'); }
      this.keyMenu(e.clientX, e.clientY);
      return;
    }
    const bar = (this.barHits || []).find((b) => p.y >= b.y && p.y < b.y + ROW);
    if (bar && p.x >= bar.x0 - 4 && p.x <= bar.x1 + 4) { if (!store.selection.includes(bar.id)) store.select(bar.id); this.app.layerContextMenu(e.clientX, e.clientY); return; }
    this.keyMenu(e.clientX, e.clientY);
  }
}

function drawKey(c, x, y, k, on) {
  c.fillStyle = on ? '#ff7a2b' : '#cfcac3';
  c.strokeStyle = on ? '#fff' : '#0c0c0e';
  c.lineWidth = 1;
  c.beginPath();
  const easy = k.in === 'bezier' && k.out === 'bezier';
  if (k.out === 'hold') c.rect(x - 4.5, y - 4.5, 9, 9);
  else if (easy) { c.moveTo(x - 5, y - 6); c.lineTo(x + 5, y - 6); c.lineTo(x + 1.5, y); c.lineTo(x + 5, y + 6); c.lineTo(x - 5, y + 6); c.lineTo(x - 1.5, y); c.closePath(); }
  else if (k.in === 'bezier' || k.out === 'bezier') c.arc(x, y, 5, 0, 7);
  else { c.moveTo(x, y - 6); c.lineTo(x + 6, y); c.lineTo(x, y + 6); c.lineTo(x - 6, y); c.closePath(); }
  c.fill(); c.stroke();
}
export const hexA = (hex, a) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};
export { animPaths, MATTE_MODES };
