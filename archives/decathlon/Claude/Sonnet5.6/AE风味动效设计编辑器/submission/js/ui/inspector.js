// 属性面板：图层 / 多选 / 合成 / 节点
import { store } from '../core/store.js';
import { h, clear, icon, menu, numberField, select, toast } from './dom.js';
import * as A from './actions.js';
import { layerGroups } from './props.js';
import { hasKeys, findKey } from '../core/anim.js';
import { LAYER_TYPES, BLEND_MODES, MATTE_MODES, EFFECTS, SHAPE_OPS, DEFORMERS, newPin } from '../core/project.js';
import { NODE_TYPES, nodeInputs, nodeOutputs, nodeErrors, evalNode, TYPE_NAMES } from '../geom/nodes.js';
import { findNode } from '../core/eval.js';
import { INSTRUMENTS } from '../audio/synth.js';
import { rgbToHex, hexToRgb } from '../core/math.js';
import { ENV_PRESETS } from '../render/env.js';
import { rectPath, ellipsePath, polygonPath, starPath } from '../geom/path.js';
import { FONTS } from '../text/fonts.js';

export class Inspector {
  constructor(app) {
    this.app = app;
    this.el = h('aside', { class: 'inspector', 'aria-label': '属性' });
    this.body = h('div', { class: 'insp-body' });
    this.head = h('div', { class: 'panel-head' }, '属性');
    this.el.append(this.head, this.body);
    this.collapsed = new Set();
    this.exprOpen = new Set();
    this.updaters = [];
    this.sig = '';
    this.scrubbing = false;
  }
  signature() {
    const comp = store.comp;
    const brief = (obj) => JSON.stringify(obj, (k, v) => (v && typeof v === 'object' && typeof v.k === 'string' && 'value' in v ? `${v.k}|${!!v.keys?.length}|${v.exprOn}|${v.expr || ''}` : v));
    let s = `${comp.id}|${store.selection.join()}|${this.app.tab}|${store.selectedNodes.join()}|${[...this.collapsed].join()}|${[...this.exprOpen].join()}|${comp.layers.map((l) => l.id + l.name).join()}|${store.project.compOrder.join()}`;
    if (this.app.tab === 'nodes' && store.selectedNodes.length) s += store.selectedNodes.map((id) => brief(findNode(comp.graph, id))).join() + brief(Object.values(comp.graph.nodes).map((n) => [n.id, n.name, n.inputs]));
    else if (store.selection.length === 1) s += brief(store.primary) + Object.values(comp.graph.nodes).map((n) => n.id + n.name).join();
    else if (!store.selection.length) s += brief({ ...comp, layers: undefined, graph: undefined });
    return s;
  }
  refresh(force = false) {
    const sig = this.signature();
    const active = document.activeElement;
    const typing = active && this.el.contains(active) && /^(INPUT|TEXTAREA)$/.test(active.tagName) && active.type !== 'checkbox';
    const selKey = `${store.compId}|${store.selection.join()}|${store.selectedNodes.join()}`;
    if (force || (sig !== this.sig && !this.scrubbing && (!typing || selKey !== this.selKey))) {
      this.sig = sig;
      this.selKey = selKey;
      this.build();
    }
    for (const u of this.updaters) u();
  }
  build() {
    const top = this.body.scrollTop;
    clear(this.body);
    this.updaters = [];
    if (this.app.tab === 'nodes' && store.selectedNodes.length) this.buildNode();
    else if (!store.selection.length) this.buildComp();
    else if (store.selection.length > 1) this.buildMulti();
    else if (store.primary) this.buildLayer(store.primary);
    else this.buildComp();
    this.body.scrollTop = top;
  }
  // ---------- 通用控件 ----------
  section(id, title, content, actions = []) {
    const open = !this.collapsed.has(id);
    const head = h('div', { class: 'sec-head' },
      h('button', { class: `sec-title${open ? ' open' : ''}`, type: 'button', 'aria-expanded': String(open), onclick: () => { if (open) this.collapsed.add(id); else this.collapsed.delete(id); this.refresh(true); } }, h('span', { class: 'tri' }, '▸'), title),
      h('span', { class: 'sec-actions' }, actions));
    return h('section', { class: 'sec' }, head, open ? h('div', { class: 'sec-body' }, content) : null);
  }
  act(ic, title, fn, on) {
    return h('button', { class: `icon-btn sm${on ? ' on' : ''}`, type: 'button', title, 'aria-label': title, onclick: (e) => { e.stopPropagation(); fn(e); this.app.refresh(); } }, typeof ic === 'string' && ic.length > 2 ? icon(ic, 12) : ic);
  }
  row(label, ...content) { return h('div', { class: 'row' }, h('span', { class: 'rlabel' }, label), h('span', { class: 'rctl' }, content)); }
  change(label, fn) { store.commit(label, fn); this.app.refresh(); }
  check(label, value, fn) {
    return h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!value, onchange: (e) => { this.change(label, () => fn(e.target.checked)); } }), h('span', null, label));
  }
  pick(label, options, value, fn) { return this.row(label, select(options, value, (v) => this.change(label, () => fn(v)))); }
  plainNum(label, value, fn, opts = {}) {
    return this.row(label, numberField({ value, step: opts.step || 1, min: opts.min, max: opts.max, unit: opts.unit || '', onBegin: () => { this.scrubbing = true; store.begin(label); }, onInput: (v) => { fn(v); store.touch('value'); }, onEnd: () => { this.scrubbing = false; store.end(); this.app.refresh(); } }));
  }
  scrubHooks(label) {
    return { onBegin: () => { this.scrubbing = true; store.begin(`修改 ${label}`); }, onEnd: () => { this.scrubbing = false; store.end(); this.app.refresh(); } };
  }

  // 一个可动画属性的行（带秒表、关键帧导航、表达式）
  propRow(owner, item) {
    const p = item.path;
    const prop = store.prop(owner, p);
    if (!prop) return null;
    const key = `${owner}|${p}`;
    const t = store.time;
    const v0 = store.scene.value(store.comp, owner, p, t);
    const write = (v) => { store.writeProp(store.prop(owner, p), v); store.touch('value'); };
    const ctl = h('span', { class: 'rctl' });
    const sets = [];
    const hooks = this.scrubHooks(item.label);
    if (prop.k === 'num') {
      const f = numberField({ value: v0, step: item.step || 1, min: item.min, max: item.max, unit: item.unit || '', ...hooks, onInput: write });
      ctl.append(f); sets.push((v) => f.set(v));
    } else if (prop.k === 'vec2' || prop.k === 'vec3') {
      const dims = item.dims || v0.length;
      for (let d = 0; d < dims; d++) {
        const f = numberField({ value: v0[d], step: item.step || 1, unit: item.unit || '', ...hooks, onInput: (v) => { const cur = store.value(owner, p).slice(); cur[d] = v; write(cur); } });
        ctl.append(f); sets.push((val) => f.set(val[d]));
      }
      if (/scale$/.test(p) && p.startsWith('transform')) {
        ctl.append(h('button', { class: 'mini', type: 'button', title: '按当前比例统一缩放到 X 值', onclick: () => { const c = store.value(owner, p); this.change('统一缩放', () => store.writeProp(store.prop(owner, p), c.map(() => c[0]))); } }, '锁比'));
      }
    } else if (prop.k === 'color') {
      const c = h('input', { type: 'color', class: 'pcolor', value: rgbToHex(v0) });
      const hex = h('span', { class: 'hex' }, rgbToHex(v0));
      c.addEventListener('input', () => { if (!this.scrubbing) { this.scrubbing = true; store.begin(`修改 ${item.label}`); } write(hexToRgb(c.value)); });
      c.addEventListener('change', () => { this.scrubbing = false; store.end(); this.app.refresh(); });
      ctl.append(c, hex); sets.push((v) => { c.value = rgbToHex(v); hex.textContent = rgbToHex(v); });
    } else if (prop.k === 'str') {
      const ta = h('textarea', { class: 'ptextarea', rows: item.multiline ? 3 : 1, spellcheck: false, 'data-text': owner });
      ta.value = v0;
      let editing = false;
      ta.addEventListener('input', () => { if (!editing) { editing = true; store.begin('编辑文字'); } write(ta.value); this.app.refresh(); });
      const stop = () => { if (editing) { editing = false; store.end(); this.app.refresh(); } };
      ta.addEventListener('change', stop); ta.addEventListener('blur', stop);
      ctl.append(ta); sets.push((v) => { if (document.activeElement !== ta) ta.value = v; });
    } else if (prop.k === 'enum') {
      const s = select(item.options || [[v0, v0]], v0, (v) => this.change(item.label, () => store.writeProp(store.prop(owner, p), v)));
      ctl.append(s); sets.push((v) => { s.value = v; });
    } else if (prop.k === 'bool') {
      const c = h('input', { type: 'checkbox', checked: v0, onchange: () => this.change(item.label, () => store.writeProp(store.prop(owner, p), c.checked)) });
      ctl.append(c); sets.push((v) => { c.checked = v; });
    } else if (prop.k === 'path') {
      ctl.append(h('span', { class: 'ptext' }, `${v0.length} 条轮廓 · ${v0.reduce((a, q) => a + q.v.length, 0)} 个顶点（画布上编辑）`));
    }
    const animated = hasKeys(prop);
    const hasExpr = !!prop.expr;
    const stopwatch = h('button', { class: `flag stopwatch${animated ? ' on' : ''}`, type: 'button', title: animated ? '关闭关键帧（保留当前值）' : '开启关键帧', 'aria-label': `${item.label} 关键帧开关`, onclick: () => { A.toggleStopwatch(owner, p); this.app.refresh(); } }, icon('stopwatch', 12));
    const keyBtn = h('button', { class: 'knav', type: 'button', title: '添加／删除当前时刻关键帧', onclick: () => { A.addKeyNow(owner, p); this.app.refresh(); } }, '◆');
    const jump = (dir) => { const keys = store.prop(owner, p)?.keys || []; const k = dir < 0 ? [...keys].reverse().find((x) => x.t < store.time - 1e-4) : keys.find((x) => x.t > store.time + 1e-4); if (k) store.setTime(k.t); };
    const nav = h('span', { class: 'pnav' }, animated ? [h('button', { class: 'knav', type: 'button', title: '上一关键帧', onclick: () => jump(-1) }, '◂'), keyBtn, h('button', { class: 'knav', type: 'button', title: '下一关键帧', onclick: () => jump(1) }, '▸')] : null);
    const fx = h('button', { class: `fxbtn${hasExpr && prop.exprOn !== false ? ' on' : ''}`, type: 'button', title: '表达式', 'aria-label': `${item.label} 表达式`, onclick: () => { if (this.exprOpen.has(key)) this.exprOpen.delete(key); else this.exprOpen.add(key); this.refresh(true); if (this.exprOpen.has(key)) this.el.querySelector(`textarea[data-expr="${key}"]`)?.focus(); } }, 'ƒx');
    const label = h('button', { class: `rlabel${store.focusProps.some((f) => f.o === owner && f.p === p) ? ' focus' : ''}`, type: 'button', title: '单击在曲线视图中显示', onclick: () => { store.focusProps = [{ o: owner, p }]; this.app.refresh(); } }, item.label);
    const row = h('div', { class: 'row prop' }, stopwatch, label, ctl, nav, fx);
    const wrap = h('div', { class: 'prop-wrap' }, row);
    const errEl = h('div', { class: 'expr-error', role: 'alert' });
    if (this.exprOpen.has(key) || hasExpr) {
      const open = this.exprOpen.has(key);
      if (open) {
        const ta = h('textarea', { class: 'expr', rows: 3, spellcheck: false, 'data-expr': key, placeholder: '例如 wiggle(3, 30) 或 thisComp.layer("控制器").transform.rotation' });
        ta.value = prop.expr || '';
        const apply = () => {
          const text = ta.value.trim();
          const cur = store.prop(owner, p);
          if ((cur.expr || '') === text) return;
          store.commit(text ? '编辑表达式' : '删除表达式', () => { const q = store.prop(owner, p); if (text) { q.expr = text; q.exprOn = true; } else { delete q.expr; delete q.exprOn; store.scene.errors.delete(`${store.compId}|${owner}|${p}`); } });
          this.app.refresh();
        };
        ta.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); apply(); ta.blur(); this.refresh(true); } if (e.key === 'Escape') { ta.value = store.prop(owner, p).expr || ''; ta.blur(); } });
        ta.addEventListener('blur', apply);
        wrap.append(ta, h('div', { class: 'expr-tools' },
          h('button', { class: 'chip', type: 'button', onclick: (e) => this.exprMenu(e, ta, apply) }, '插入…'),
          h('button', { class: `chip${prop.exprOn !== false && prop.expr ? ' on' : ''}`, type: 'button', disabled: !prop.expr, onclick: () => this.change('开关表达式', () => { const q = store.prop(owner, p); q.exprOn = q.exprOn === false; }) }, prop.exprOn === false ? '已停用' : '启用中'),
          h('span', { class: 'hint' }, 'Ctrl+Enter 应用')));
      } else {
        wrap.append(h('button', { class: `expr-preview${prop.exprOn === false ? ' off' : ''}`, type: 'button', title: prop.expr, onclick: () => { this.exprOpen.add(key); this.refresh(true); } }, prop.expr.split('\n')[0]));
      }
      wrap.append(errEl);
    }
    this.updaters.push(() => {
      const v = store.scene.value(store.comp, owner, p, store.time);
      if (v !== undefined) sets.forEach((s) => s(v));
      const pr = store.prop(owner, p);
      keyBtn.classList.toggle('on', !!(pr && findKey(pr, store.frameTime())));
      const err = store.scene.errorOf(store.compId, owner, p);
      errEl.textContent = err || '';
      errEl.style.display = err ? '' : 'none';
      row.classList.toggle('error', !!err);
    });
    return wrap;
  }
  exprMenu(e, ta, apply) {
    const comp = store.comp;
    const insert = (text) => { ta.value = ta.value.trim() ? `${ta.value}\n${text}` : text; ta.focus(); apply(); this.refresh(true); };
    const names = comp.layers.filter((l) => l.type !== 'audio').slice(0, 30);
    const r = e.target.getBoundingClientRect();
    menu(r.left, r.bottom + 2, [
      { header: '常用表达式' },
      ...[['当前时间驱动', 'value + time * 90'], ['可复现摆动', 'wiggle(3, 30)'], ['循环关键帧', 'loopOut("cycle")'], ['往返循环', 'loopOut("pingpong")'], ['线性映射', 'linear(time, 0, 2, 0, 100)'], ['缓动映射', 'ease(time, 1, 2, value, value)'], ['读取自身过去值', 'valueAtTime(time - 0.5)'], ['向量分量', '[value[0], value[1] + Math.sin(time * 6) * 40]']].map(([label, code]) => ({ label: `${label}：${code}`, action: () => insert(code) })),
      '-',
      { label: '引用图层属性', sub: names.map((l) => ({ label: l.name, sub: [...['position', 'rotation', 'scale', 'opacity'].map((k) => ({ label: { position: '位置', rotation: '旋转', scale: '缩放', opacity: '不透明度' }[k], action: () => insert(`thisComp.layer("${l.name}").transform.${k}`) })), ...l.effects.filter((x) => EFFECTS[x.type].control).map((x) => ({ label: x.name, action: () => insert(`thisComp.layer("${l.name}").effect("${x.name}")(1)`) }))] })) },
    ]);
  }

  // ---------- 合成 ----------
  buildComp() {
    const comp = store.comp;
    this.head.textContent = '属性 · 合成设置';
    const set = (k, v) => { store.comp[k] = v; };
    const num = (label, k, opts) => this.plainNum(label, comp[k], (v) => set(k, v), opts);
    const name = h('input', { class: 'name-input', value: comp.name, onchange: (e) => this.change('重命名合成', () => { store.comp.name = e.target.value.trim() || comp.name; }) });
    const bg = h('input', { type: 'color', class: 'pcolor', value: rgbToHex(comp.bg) });
    bg.addEventListener('input', () => { if (!this.scrubbing) { this.scrubbing = true; store.begin('背景色'); } store.comp.bg = hexToRgb(bg.value); store.touch('value'); });
    bg.addEventListener('change', () => { this.scrubbing = false; store.end(); this.app.refresh(); });
    this.body.append(
      h('div', { class: 'obj-head' }, h('span', { class: 'swatch', style: 'background:#4fb3bf' }), name),
      h('p', { class: 'muted' }, '未选择图层。单击画布或时间轴中的图层进行编辑；下面是当前合成的设置。'),
      this.section('comp-base', '尺寸与时间', [
        num('宽度', 'width', { min: 16, max: 4096 }), num('高度', 'height', { min: 16, max: 4096 }),
        num('帧率', 'fps', { min: 1, max: 120 }),
        this.plainNum('时长', comp.duration, (v) => { const c = store.comp; c.duration = Math.max(1 / c.fps, v); c.workEnd = Math.min(c.duration, c.workEnd); if (c.workEnd <= c.workStart) c.workStart = 0; }, { min: 0.1, max: 600, unit: 's', step: 0.1 }),
        num('工作区起点', 'workStart', { min: 0, unit: 's', step: 0.05 }), num('工作区终点', 'workEnd', { min: 0, unit: 's', step: 0.05 }),
        this.row('背景色', bg),
        this.plainNum('背景不透明', Math.round(comp.bgAlpha * 100), (v) => { store.comp.bgAlpha = v / 100; }, { min: 0, max: 100, unit: '%' }),
      ]),
      this.section('comp-mb', '运动模糊', [
        this.check('合成运动模糊总开关', comp.motionBlur, (v) => set('motionBlur', v)),
        num('快门角度', 'shutterAngle', { min: 0, max: 720, unit: '°' }),
        num('快门相位', 'shutterPhase', { min: -360, max: 360, unit: '°' }),
        h('p', { class: 'muted' }, '图层需同时打开时间轴中的“模糊”开关。暂停时画布逐步累积出完整模糊。'),
      ]),
      this.section('comp-env', '三维环境（反射与环境光）', [
        this.pick('环境', Object.entries(ENV_PRESETS), comp.env.preset, (v) => { store.comp.env.preset = v; }),
        this.propRow('comp', { path: 'env.intensity', label: '环境强度', unit: '%', min: 0 }),
        this.propRow('comp', { path: 'env.rotation', label: '环境旋转', unit: '°' }),
      ]),
    );
  }

  // ---------- 多选 ----------
  buildMulti() {
    const layers = store.selectedLayers();
    this.head.textContent = `属性 · 已选 ${layers.length} 个图层`;
    const btn = (label, fn) => h('button', { class: 'btn', type: 'button', onclick: () => { fn(); this.app.refresh(); } }, label);
    const align = (axis, where) => {
      const vp = this.app.viewport, t = store.frameTime();
      const boxes = layers.filter((l) => l.type !== 'audio' && l.type !== 'camera' && l.type !== 'light').map((L) => {
        const b = vp.bounds(L) || { x0: 0, x1: 0, y0: 0, y1: 0 };
        const M = vp.world(L);
        const pts = [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]].map((q) => [M[0] * q[0] + M[4] * q[1] + M[12], M[1] * q[0] + M[5] * q[1] + M[13]]);
        const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
        return { L, x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
      });
      if (boxes.length < 2) return;
      const lo = axis === 'x' ? 'x0' : 'y0', hi = axis === 'x' ? 'x1' : 'y1', i = axis === 'x' ? 0 : 1;
      const min = Math.min(...boxes.map((b) => b[lo])), max = Math.max(...boxes.map((b) => b[hi]));
      let order = null, gap = 0;
      if (where === 'dist') {
        order = boxes.slice().sort((a, b) => a[lo] + a[hi] - b[lo] - b[hi]);
        const first = (order[0][lo] + order[0][hi]) / 2, last = (order[order.length - 1][lo] + order[order.length - 1][hi]) / 2;
        gap = (last - first) / (order.length - 1);
      }
      store.commit(where === 'dist' ? '分布图层' : '对齐图层', () => {
        for (const b of boxes) {
          const mid = (b[lo] + b[hi]) / 2;
          let d = where === 'min' ? min - b[lo] : where === 'max' ? max - b[hi] : (min + max) / 2 - mid;
          if (where === 'dist') { const k = order.indexOf(b); d = (order[0][lo] + order[0][hi]) / 2 + gap * k - mid; }
          const pm = store.scene.parentMatrix(store.comp, b.L, t);
          const det = pm[0] * pm[5] - pm[1] * pm[4] || 1;
          const delta = [i === 0 ? d : 0, i === 1 ? d : 0];
          const local = [(pm[5] * delta[0] - pm[4] * delta[1]) / det, (-pm[1] * delta[0] + pm[0] * delta[1]) / det];
          const pos = store.scene.value(store.comp, b.L.id, 'transform.position', t);
          store.writeProp(store.prop(b.L.id, 'transform.position'), [pos[0] + local[0], pos[1] + local[1], pos[2] || 0], t);
        }
      }, 'value');
    };
    const comp = store.comp;
    this.body.append(
      h('div', { class: 'obj-head' }, h('strong', null, `${layers.length} 个图层`)),
      h('ul', { class: 'sel-list' }, layers.slice(0, 12).map((l) => h('li', null, h('span', { class: 'swatch', style: `background:${l.label}` }), l.name))),
      this.section('multi-align', '对齐与分布', [h('div', { class: 'btn-grid' }, btn('左对齐', () => align('x', 'min')), btn('水平居中', () => align('x', 'mid')), btn('右对齐', () => align('x', 'max')), btn('顶对齐', () => align('y', 'min')), btn('垂直居中', () => align('y', 'mid')), btn('底对齐', () => align('y', 'max')), btn('水平分布', () => align('x', 'dist')), btn('垂直分布', () => align('y', 'dist')))]),
      this.section('multi-ops', '批量操作', [
        this.row('父级', select([['', '选择…'], ['__none', '无（解除父级）'], ...comp.layers.filter((l) => !store.selection.includes(l.id) && l.type !== 'audio').map((l) => [l.id, l.name])], '', (v) => { if (v) { A.setParent(store.selection.slice(), v === '__none' ? null : v); this.app.refresh(); } })),
        this.row('混合模式', select([['', '选择…'], ...BLEND_MODES], '', (v) => { if (v) this.change('混合模式', () => { for (const l of store.selectedLayers()) l.blend = v; }); })),
        h('div', { class: 'btn-grid' }, btn('预合成', () => A.precompose()), btn('复制', () => A.duplicateLayers()), btn('删除', () => A.deleteLayers()), btn('显示/隐藏', () => this.change('显示开关', () => { const on = !store.selectedLayers().every((l) => l.visible); for (const l of store.selectedLayers()) l.visible = on; }))),
      ]),
    );
  }

  // ---------- 单图层 ----------
  buildLayer(L) {
    const comp = store.comp;
    this.head.textContent = `属性 · ${LAYER_TYPES[L.type].name}`;
    const id = L.id;
    const get = () => store.layer(id);
    const name = h('input', { class: 'name-input', value: L.name, onchange: (e) => { this.app.renameLayer(id, e.target.value.trim() || L.name); } });
    this.body.append(h('div', { class: 'obj-head' }, h('span', { class: 'swatch', style: `background:${L.label}` }), name, h('span', { class: 'muted' }, id)));
    const visual = !['camera', 'light', 'null', 'field', 'audio'].includes(L.type);
    const general = [
      L.type !== 'audio' ? this.pick('父级', [['', '无'], ...comp.layers.filter((x) => x.id !== id && x.type !== 'audio').map((x) => [x.id, x.name])], L.parent || '', () => {}) : null,
      this.row('时间范围', numberField({ value: L.inPoint, step: 0.05, unit: 's', ...this.scrubHooks('入点'), onInput: (v) => { get().inPoint = Math.max(0, Math.min(v, get().outPoint - 1 / comp.fps)); store.touch('value'); } }), h('span', null, '→'), numberField({ value: L.outPoint, step: 0.05, unit: 's', ...this.scrubHooks('出点'), onInput: (v) => { get().outPoint = Math.max(get().inPoint + 1 / comp.fps, v); store.touch('value'); } })),
    ];
    // 父级下拉需要走保持画面的命令
    if (general[0]) {
      const sel = general[0].querySelector('select');
      const clone = sel.cloneNode(true);
      clone.value = L.parent || '';
      clone.addEventListener('change', () => { A.setParent([id], clone.value || null); this.app.refresh(); });
      sel.replaceWith(clone);
    }
    if (visual && L.type !== 'adjustment') general.push(this.pick('混合模式', BLEND_MODES, L.blend, (v) => { get().blend = v; }));
    if (visual) {
      general.push(this.pick('轨道遮罩', [['', '无'], ...comp.layers.filter((x) => x.id !== id && !['camera', 'light', 'audio', 'null', 'field'].includes(x.type)).map((x) => [x.id, x.name])], L.matte?.layer || '', (v) => {
        const x = get();
        if (!v) x.matte = null;
        else { x.matte = { layer: v, mode: x.matte?.mode || 'alpha' }; const src = store.layer(v); if (src) src.visible = false; }
      }));
      if (L.matte) general.push(this.pick('遮罩方式', MATTE_MODES, L.matte.mode, (v) => { get().matte.mode = v; }));
      if (L.threeD && L.type !== 'geo' && L.type !== 'particles') general.push(h('div', { class: 'checks' }, this.check('接受灯光', L.lit, (v) => { get().lit = v; }), this.check('投射阴影', L.castShadow, (v) => { get().castShadow = v; }), this.check('接收阴影', L.receiveShadow !== false, (v) => { get().receiveShadow = v; })));
      if (L.type === 'geo') general.push(h('div', { class: 'checks' }, this.check('投射阴影', L.castShadow, (v) => { get().castShadow = v; }), this.check('接收阴影', L.receiveShadow !== false, (v) => { get().receiveShadow = v; })));
    }
    this.body.append(this.section('general', '图层', general));

    const groups = layerGroups(comp, L);
    for (const g of groups) {
      const content = [];
      const actions = [];
      if (g.shapeItem) {
        actions.push(this.act('trash', '删除图形', () => this.change('删除图形', () => { const s = get().shape; s.items = s.items.filter((i) => i.id !== g.shapeItem.id); })));
        if (g.shapeItem.type !== 'path') content.push(h('button', { class: 'btn sm', type: 'button', onclick: () => this.toPath(id, g.shapeItem.id) }, '转换为贝塞尔路径'));
      }
      if (g.shapeOp) {
        actions.push(this.act(g.shapeOp.on !== false ? 'eye' : 'dots', '启用／停用算子', () => this.change('开关算子', () => { const o = get().shape.ops.find((q) => q.id === g.shapeOp.id); o.on = o.on === false; }), g.shapeOp.on !== false));
        actions.push(this.act('up', '上移（先执行）', () => this.change('调整算子顺序', () => A.moveListItem(get().shape.ops, g.shapeOp.id, -1))));
        actions.push(this.act('down', '下移（后执行）', () => this.change('调整算子顺序', () => A.moveListItem(get().shape.ops, g.shapeOp.id, 1))));
        actions.push(this.act('trash', '删除算子', () => this.change('删除算子', () => { const s = get().shape; s.ops = s.ops.filter((i) => i.id !== g.shapeOp.id); })));
      }
      if (g.effect) {
        actions.push(this.act(g.effect.on ? 'eye' : 'dots', '启用／停用效果', () => this.change('开关效果', () => { const e = get().effects.find((x) => x.id === g.effect.id); e.on = !e.on; }), g.effect.on));
        actions.push(this.act('up', '上移', () => A.moveEffect(id, g.effect.id, -1)));
        actions.push(this.act('down', '下移', () => A.moveEffect(id, g.effect.id, 1)));
        actions.push(this.act('trash', '删除效果', () => A.removeEffect(id, g.effect.id)));
      }
      if (g.mask) {
        const m = g.mask;
        actions.push(this.act('up', '上移', () => this.change('调整蒙版顺序', () => A.moveListItem(get().masks, m.id, -1))));
        actions.push(this.act('trash', '删除蒙版', () => this.change('删除蒙版', () => { const x = get(); x.masks = x.masks.filter((q) => q.id !== m.id); })));
        content.push(this.pick('模式', [['add', '相加'], ['subtract', '相减'], ['intersect', '交集'], ['none', '无']], m.mode, (v) => { get().masks.find((q) => q.id === m.id).mode = v; }), this.check('反转', m.inverted, (v) => { get().masks.find((q) => q.id === m.id).inverted = v; }));
      }
      if (g.animator) {
        const a = g.animator;
        const find = () => get().text.animators.find((q) => q.id === a.id);
        actions.push(this.act('trash', '删除动画器', () => this.change('删除动画器', () => { const x = get().text; x.animators = x.animators.filter((q) => q.id !== a.id); })));
        content.push(this.pick('按', [['char', '字符'], ['word', '词'], ['line', '行']], a.basedOn, (v) => { find().basedOn = v; }), this.pick('选区形状', [['smooth', '平滑'], ['ramp', '斜坡']], a.shape, (v) => { find().shape = v; }));
      }
      if (g.deformer) {
        const d = g.deformer;
        const find = () => get().geo.deformers.find((q) => q.id === d.id);
        actions.push(this.act(d.on !== false ? 'eye' : 'dots', '启用／停用', () => this.change('开关变形器', () => { find().on = find().on === false; }), d.on !== false));
        actions.push(this.act('up', '上移', () => this.change('调整变形顺序', () => A.moveListItem(get().geo.deformers, d.id, -1))));
        actions.push(this.act('down', '下移', () => this.change('调整变形顺序', () => A.moveListItem(get().geo.deformers, d.id, 1))));
        actions.push(this.act('trash', '删除变形器', () => this.change('删除变形器', () => { const x = get().geo; x.deformers = x.deformers.filter((q) => q.id !== d.id); })));
        if (d.type === 'field' || d.type === 'squash') content.push(this.pick('空间场', [['', '（无）'], ...comp.layers.filter((x) => x.type === 'field').map((x) => [x.id, x.name])], d.field || '', (v) => { find().field = v || null; }));
      }
      if (g.emitter) this.emitterControls(L, g.emitter, content, actions);
      if (g.attractor) actions.push(this.act('trash', '删除', () => this.change('删除吸引点', () => { const x = get().particles; x.attractors = x.attractors.filter((q) => q.id !== g.attractor.id); })));
      if (g.pfield) actions.push(this.act('trash', '断开场', () => this.change('断开空间场', () => { const x = get().particles; x.fields = x.fields.filter((q) => q.id !== g.pfield.id); })));
      if (g.forces) {
        const fields = comp.layers.filter((x) => x.type === 'field');
        actions.push(this.act('plus', '添加吸引／排斥点', () => A.addAttractor(id)));
        content.push(h('div', { class: 'btn-row' }, fields.map((f) => h('button', { class: 'btn sm', type: 'button', onclick: () => { A.addParticleField(id, f.id); this.app.refresh(); } }, `＋ ${f.name}`)), fields.length ? null : h('span', { class: 'muted' }, '新建空间场后可在此连接')));
      }
      if (g.collision) {
        const col = L.particles.collision;
        content.push(this.check('启用碰撞', col.on, (v) => { get().particles.collision.on = v; }));
        const targets = comp.layers.filter((x) => ['geo', 'shape', 'solid', 'text'].includes(x.type) && x.id !== id);
        content.push(h('div', { class: 'checks col' }, h('span', { class: 'muted' }, '碰撞体'), targets.map((x) => this.check(x.name, col.colliders.includes(x.id), (v) => { const c = get().particles.collision; c.colliders = c.colliders.filter((q) => q !== x.id); if (v) c.colliders.push(x.id); }))));
        content.push(h('div', { class: 'checks' }, this.check('撞击变色与改寿命', col.colorOn, (v) => { get().particles.collision.colorOn = v; }), this.check('撞击产生次级粒子', col.secondary, (v) => { get().particles.collision.secondary = v; })));
      }
      if (g.look) {
        content.push(this.pick('混合', [['add', '相加发光'], ['over', '普通覆盖']], L.particles.blend, (v) => { get().particles.blend = v; }));
        content.push(this.pick('形状', [['streak', '速度拉丝'], ['dot', '圆点']], L.particles.shape, (v) => { get().particles.shape = v; }));
        content.push(this.plainNum('粒子上限', L.particles.maxParticles, (v) => { get().particles.maxParticles = Math.round(v); }, { min: 10, max: 20000, step: 10 }));
        content.push(this.plainNum('随机种子', L.particles.seed, (v) => { get().particles.seed = Math.round(v); }, { min: 0, max: 9999 }));
      }
      if (g.trail) content.push(this.check('启用拖尾', L.particles.trail.on, (v) => { get().particles.trail.on = v; }));
      if (g.fill) content.push(h('div', { class: 'checks' }, this.check('填充', L.shape.fill.on, (v) => { get().shape.fill.on = v; }), this.check('渐变', L.shape.fill.gradientOn, (v) => { get().shape.fill.gradientOn = v; })), this.pick('多轮廓规则', [['evenodd', '奇偶（嵌套成孔）'], ['nonzero', '非零']], L.shape.fill.rule, (v) => { get().shape.fill.rule = v; }));
      if (g.stroke) content.push(this.check('描边', L.shape.stroke.on, (v) => { get().shape.stroke.on = v; }), this.pick('端点', [['round', '圆头'], ['butt', '平头'], ['square', '方头']], L.shape.stroke.cap, (v) => { get().shape.stroke.cap = v; }), this.pick('转角', [['round', '圆角'], ['miter', '尖角'], ['bevel', '斜角']], L.shape.stroke.join, (v) => { get().shape.stroke.join = v; }));
      if (g.material) content.push(this.pick('受热场', [['', '（整体发光）'], ...comp.layers.filter((x) => x.type === 'field').map((x) => [x.id, x.name])], L.geo.material.heatField || '', (v) => { get().geo.material.heatField = v || null; }));
      if (g.field) {
        const f = L.field;
        content.push(this.pick('类型', [['falloff', '距离衰减'], ['noise', '噪声'], ['vortex', '旋涡']], f.type, (v) => { get().field.type = v; }));
        content.push(this.pick('范围形状', [['sphere', '球形'], ['box', '盒形'], ['linear', '线性平面']], f.shape, (v) => { get().field.shape = v; }));
        if (f.type === 'falloff') content.push(this.pick('方向', [['radial', '由中心向外'], ['fixed', '固定向量']], f.direction, (v) => { get().field.direction = v; }));
      }
      if (g.precomp) this.precompControls(L, content);
      if (g.audio) {
        const a = L.audio;
        content.push(this.pick('音色', Object.entries(INSTRUMENTS).map(([k, v]) => [k, v.name]), a.instrument, (v) => { get().audio.instrument = v; }));
        const ta = h('textarea', { class: 'ptextarea', rows: 3, spellcheck: false });
        ta.value = a.notes;
        ta.addEventListener('change', () => this.change('编辑音符', () => { get().audio.notes = ta.value; }));
        content.push(this.row('音符', ta), h('p', { class: 'muted' }, '格式：时间(秒，相对入点):音高:力度:时长，空格分隔，如 0:D2:1 0.5:A2:0.6'));
      }
      if (g.pins) content.push(h('div', { class: 'list' }, L.pins.map((pin, i) => h('div', { class: 'row' }, h('span', { class: 'rlabel' }, `图钉 ${i + 1}`), h('span', { class: 'rctl' }, select([['position', '位置'], ['rotate', '旋转'], ['scale', '缩放']], pin.type, (v) => this.change('图钉类型', () => { get().pins.find((q) => q.id === pin.id).type = v; })), this.act('trash', '删除图钉', () => A.removePin(id, pin.id)))))));
      for (const it of g.items) { const r = this.propRow(id, it); if (r) content.push(r); }
      if (g.id === 'text') {
        content.splice(1, 0,
          this.pick('字体', Object.entries(FONTS).map(([k, v]) => [k, v.name]), L.text.font, (v) => { get().text.font = v; }),
          h('p', { class: 'muted' }, `字符范围：${FONTS[L.text.font]?.range || ''}`),
          this.pick('对齐', [['left', '左对齐'], ['center', '居中'], ['right', '右对齐']], L.text.align, (v) => { get().text.align = v; }),
          h('div', { class: 'checks' }, this.check('填充', L.text.fillOn, (v) => { get().text.fillOn = v; }), this.check('描边', L.text.strokeOn, (v) => { get().text.strokeOn = v; })));
      }
      if (g.id === 'camera') {
        content.unshift(this.check('启用景深', L.camera.dofOn, (v) => { get().camera.dofOn = v; }));
        content.push(h('p', { class: 'muted' }, '光圈越大，离对焦距离越远的部分越模糊。画布辅助中虚线框为对焦平面。'));
      }
      if (g.id === 'light') content.unshift(this.pick('类型', [['directional', '平行光'], ['point', '点光']], L.light.type, (v) => { get().light.type = v; }), this.check('投射真实阴影', L.light.castShadow, (v) => { get().light.castShadow = v; }));
      if (g.id === 'prim') content.unshift(this.pick('形体', [['box', '立方体'], ['rounded', '圆角块'], ['sphere', '球体'], ['cylinder', '圆柱'], ['torus', '圆环'], ['plane', '平面']], L.geo.primitive.shape, (v) => { get().geo.primitive.shape = v; }));
      if (g.id === 'extrude') this.sourceControls(L, content);
      this.body.append(this.section(g.id, g.title, content, actions));
    }
    // 添加入口
    const adds = [];
    const addBtn = (label, items) => h('button', { class: 'btn', type: 'button', onclick: (e) => { const r = e.target.getBoundingClientRect(); menu(r.left, r.bottom + 2, items()); } }, label);
    if (L.type === 'shape') {
      adds.push(addBtn('添加图形', () => [['rect', '矩形'], ['ellipse', '椭圆'], ['polygon', '多边形'], ['star', '星形']].map(([k, label]) => ({ label, action: () => { A.addShapeItem(id, k); this.app.refresh(); } }))));
      adds.push(addBtn('添加算子', () => Object.entries(SHAPE_OPS).map(([k, label]) => ({ label, action: () => { A.addShapeOp(id, k); this.app.refresh(); } }))));
    }
    if (L.type === 'text') {
      adds.push(addBtn('添加文字动画器', () => [{ label: '逐字动画器', action: () => { A.addAnimator(id); this.app.refresh(); } }]));
      adds.push(h('button', { class: 'btn', type: 'button', onclick: () => this.app.textToShape(id) }, '转为形状'));
    }
    if (L.type === 'geo') adds.push(addBtn('添加变形器', () => Object.entries(DEFORMERS).map(([k, label]) => ({ label, action: () => { A.addDeformer(id, k); this.app.refresh(); } }))));
    if (L.type === 'particles') adds.push(addBtn('添加发射器', () => [['point', '点'], ['path', '曲线（形状图层）'], ['surface', '几何表面（三维图层）']].map(([k, label]) => ({ label, action: () => { A.addEmitter(id, k); this.app.refresh(); } }))));
    if (visual && L.type !== 'particles') {
      adds.push(addBtn('添加蒙版', () => [{ label: '矩形蒙版', action: () => { A.addMaskShape(id, 'rect'); this.app.refresh(); } }, { label: '椭圆蒙版', action: () => { A.addMaskShape(id, 'ellipse'); this.app.refresh(); } }]));
    }
    if (!['camera', 'light', 'audio'].includes(L.type)) adds.push(addBtn('添加效果', () => Object.entries(EFFECTS).map(([k, d]) => ({ label: d.name, disabled: !d.control && ['null', 'field', 'particles'].includes(L.type), action: () => { A.addEffect(k, [id]); this.app.refresh(); } }))));
    this.body.append(h('div', { class: 'btn-row adds' }, adds));
    if (L.type === 'particles') {
      const st = h('p', { class: 'muted' });
      this.body.append(st);
      this.updaters.push(() => { const s = this.app.viewport.renderer.particles.stats(store.scene, store.comp, store.primary || L, store.time); st.textContent = `当前时刻：存活 ${s.alive} · 累计发射 ${s.spawned} · 碰撞 ${s.collisions} 次（固定步长模拟，任意跳转结果一致）`; });
    }
  }
  emitterControls(L, e, content, actions) {
    const id = L.id, comp = store.comp;
    const get = () => store.layer(id).particles.emitters.find((q) => q.id === e.id);
    actions.push(this.act(e.on !== false ? 'eye' : 'dots', '启用／停用发射器', () => this.change('开关发射器', () => { get().on = get().on === false; }), e.on !== false));
    actions.push(this.act('trash', '删除发射器', () => this.change('删除发射器', () => { const x = store.layer(id).particles; x.emitters = x.emitters.filter((q) => q.id !== e.id); })));
    content.push(this.pick('类型', [['point', '点'], ['path', '曲线'], ['surface', '几何表面']], e.type, (v) => { get().type = v; }));
    if (e.type !== 'point') {
      const srcs = comp.layers.filter((x) => (e.type === 'surface' ? x.type === 'geo' : ['shape', 'text'].includes(x.type)));
      content.push(this.pick('来源图层', [['', '（无）'], ...srcs.map((x) => [x.id, x.name])], e.source || '', (v) => { get().source = v || null; }));
      if (e.type === 'surface') {
        content.push(this.pick('受场加权', [['', '整个表面均匀'], ...comp.layers.filter((x) => x.type === 'field').map((x) => [x.id, x.name])], e.weightField || '', (v) => { get().weightField = v || null; }));
        content.push(this.check('沿表面法线发射', e.useNormal !== false, (v) => { get().useNormal = v; }));
      }
    }
    content.push(this.plainNum('开始时间', e.startTime || 0, (v) => { get().startTime = v; }, { unit: 's', step: 0.05, min: 0 }));
    const bursts = h('input', { class: 'text-input', value: (e.bursts || []).map((b) => `${+b.t.toFixed(3)}:${b.count}`).join(' '), placeholder: '时间:数量 …' });
    bursts.addEventListener('change', () => this.change('编辑爆发', () => { get().bursts = bursts.value.split(/[\s,;]+/).map((s) => s.split(':').map(Number)).filter((a) => a.length === 2 && a.every(isFinite)).map(([t, count]) => ({ t, count })); }));
    content.push(this.row('爆发', bursts));
  }
  precompControls(L, content) {
    const id = L.id;
    const get = () => store.layer(id);
    const p = L.precomp;
    content.push(this.pick('来源合成', store.project.compOrder.filter((c) => c !== store.compId).map((c) => [c, store.project.comps[c].name]), p.compId, (v) => { get().precomp.compId = v; }));
    content.push(h('div', { class: 'btn-row' },
      h('button', { class: 'btn sm', type: 'button', onclick: () => store.openComp(get().precomp.compId) }, '打开合成'),
      h('button', { class: `btn sm${p.timeRemapOn ? ' on' : ''}`, type: 'button', onclick: () => { A.toggleTimeRemap(id); this.app.refresh(); } }, p.timeRemapOn ? '关闭时间重映射' : '启用时间重映射'),
      h('button', { class: 'btn sm', type: 'button', onclick: () => { A.reverseTime(id); this.app.refresh(); } }, '时间反向'),
      h('button', { class: 'btn sm', type: 'button', onclick: () => { A.freezeFrame(id); this.app.refresh(); } }, '冻结当前帧')));
    content.push(this.plainNum('开始时间', p ? L.startTime : 0, (v) => { const x = get(); const dt = v - x.startTime; x.startTime = v; x.inPoint += dt; x.outPoint += dt; }, { unit: 's', step: 0.05 }));
    content.push(this.plainNum('时间伸缩', p.stretch, (v) => { get().precomp.stretch = Math.max(1, v); }, { unit: '%', min: 1, max: 1000 }));
    content.push(this.check('折叠变换（保持三维与混合模式）', p.collapse, (v) => { get().precomp.collapse = v; }));
    const t = h('p', { class: 'muted' });
    content.push(t);
    this.updaters.push(() => { const x = store.layer(id); if (x) t.textContent = `当前时刻的源时间：${store.scene.innerTime(store.comp, x, store.time).toFixed(2)} s`; });
  }
  sourceControls(L, content) {
    const id = L.id, comp = store.comp;
    const get = () => store.layer(id);
    const src = L.geo.source;
    const nodes = Object.values(comp.graph.nodes).filter((n) => nodeOutputs(n).some((o) => o[1] === 'geo'));
    const layers = comp.layers.filter((x) => x.id !== id && ['shape', 'text', 'solid', 'geo', 'precomp'].includes(x.type));
    const value = src.type === 'node' ? `n:${src.nodeId}` : src.type === 'layer' ? `l:${src.layerId}` : 'p';
    content.unshift(this.pick('几何来源', [['p', '基本体'], ...layers.map((x) => [`l:${x.id}`, `图层：${x.name}`]), ...nodes.map((n) => [`n:${n.id}`, `节点：${n.name}`])], value, (v) => {
      const g = get().geo;
      g.source = v === 'p' ? { type: 'primitive' } : v.startsWith('l:') ? { type: 'layer', layerId: v.slice(2) } : { type: 'node', nodeId: v.slice(2) };
    }));
    // 节点输出已经是实体时，图层自身的挤出参数不参与计算，避免给出无效控件
    const solid = src.type === 'node' && ['solid', 'mesh2d'].includes(evalNode(store.scene, comp, src.nodeId, null, store.time)?.type);
    if (solid) content.splice(1, content.length - 1, h('p', { class: 'muted' }, '节点输出已是实体：深度、倒角与变形在“节点”页对应节点上调整。'));
    else if (src.type !== 'primitive') content.push(this.plainNum('倒角段数', L.geo.extrude.segments, (v) => { get().geo.extrude.segments = Math.round(v); }, { min: 1, max: 8 }));
  }
  toPath(layerId, itemId) {
    this.change('转换为路径', () => {
      const L = store.layer(layerId);
      const i = L.shape.items.findIndex((q) => q.id === itemId);
      const it = L.shape.items[i];
      const V = (k) => store.value(layerId, `shape.items.${itemId}.${k}`);
      const [x, y] = V('position');
      let path;
      if (it.type === 'rect') path = rectPath(...V('size'), V('roundness'), x, y);
      else if (it.type === 'ellipse') path = ellipsePath(...V('size'), x, y);
      else if (it.type === 'polygon') path = polygonPath(Math.round(V('points')), V('radius'), x, y, (V('rotation') * Math.PI) / 180);
      else path = starPath(Math.round(V('points')), V('radius'), V('inner'), x, y, (V('rotation') * Math.PI) / 180);
      L.shape.items[i] = { id: itemId, type: 'path', name: `${it.name}路径`, path: { k: 'path', value: [path] } };
    });
  }

  // ---------- 节点 ----------
  buildNode() {
    const comp = store.comp;
    const node = findNode(comp.graph, store.selectedNodes[store.selectedNodes.length - 1]);
    if (!node) { this.buildComp(); return; }
    const def = NODE_TYPES[node.type];
    this.head.textContent = `属性 · 节点（${def.name}）`;
    const name = h('input', { class: 'name-input', value: node.name, onchange: (e) => this.change('重命名节点', () => { findNode(store.comp.graph, node.id).name = e.target.value.trim() || node.name; }) });
    this.body.append(h('div', { class: 'obj-head' }, h('span', { class: 'swatch', style: 'background:#48c6ae' }), name, h('span', { class: 'muted' }, node.id)));
    const content = [];
    const links = node.inputs || {};
    for (const [k, pd] of Object.entries(def.params)) {
      if (links[k]) { content.push(this.row(pd.label, h('span', { class: 'ptext linked' }, '由连线输入'))); continue; }
      if (pd.kind === 'layer') {
        const list = comp.layers.filter((l) => !pd.types || pd.types.includes(l.type));
        content.push(this.pick(pd.label, [['', '（未选择）'], ...list.map((l) => [l.id, l.name])], node.params[k] || '', (v) => { findNode(store.comp.graph, node.id).params[k] = v || null; }));
      } else content.push(this.propRow(node.id, { path: `params.${k}`, label: pd.label, options: pd.options, step: pd.kind === 'vec3' && /向量/.test(pd.label) ? 0.1 : 1 }));
    }
    if (def.hasPins) {
      const pins = node.params.pins || [];
      for (const [i, pin] of pins.entries()) {
        content.push(h('div', { class: 'row' }, h('span', { class: 'rlabel' }, `图钉 ${i + 1}（静止 ${pin.rest.map(Math.round).join(', ')}）`), h('span', { class: 'rctl' }, this.act('trash', '删除图钉', () => this.change('删除节点图钉', () => { const n = findNode(store.comp.graph, node.id); n.params.pins = n.params.pins.filter((q) => q.id !== pin.id); })))));
        content.push(this.propRow(node.id, { path: `params.pins.${pin.id}.position`, label: '位置', dims: 2 }));
        content.push(this.propRow(node.id, { path: `params.pins.${pin.id}.rotation`, label: '旋转', unit: '°' }));
        content.push(this.propRow(node.id, { path: `params.pins.${pin.id}.scale`, label: '缩放', unit: '%' }));
      }
      const x = h('input', { class: 'text-input', value: '0 0', title: '静止位置 x y' });
      content.push(h('div', { class: 'row' }, h('span', { class: 'rlabel' }, '新图钉位置'), h('span', { class: 'rctl' }, x, h('button', { class: 'btn sm', type: 'button', onclick: () => this.change('添加节点图钉', () => { const [px, py] = x.value.split(/[\s,]+/).map(Number); const n = findNode(store.comp.graph, node.id); n.params.pins.push(newPin(store.project, [px || 0, py || 0])); }) }, '添加'))));
    }
    this.body.append(this.section('node-params', '参数', content.length ? content : [h('p', { class: 'muted' }, '该节点没有参数')]));
    const out = h('div', { class: 'list' });
    this.body.append(this.section('node-out', '端口与当前结果', [h('div', { class: 'muted' }, `输入：${nodeInputs(node).map((i) => `${i[2]}（${TYPE_NAMES[i[1]]}）`).join('、') || '无'}`), out]));
    this.updaters.push(() => {
      clear(out);
      const n = findNode(store.comp.graph, node.id);
      if (!n) return;
      for (const [port, type, label] of nodeOutputs(n)) {
        const v = evalNode(store.scene, store.comp, n.id, port, store.time);
        out.append(h('div', { class: 'row' }, h('span', { class: 'rlabel' }, `${label}（${TYPE_NAMES[type]}）`), h('span', { class: 'rctl ptext' }, describe(type, v))));
      }
      const err = nodeErrors.get(n.id);
      if (err) out.append(h('div', { class: 'expr-error' }, err));
    });
    const users = comp.layers.filter((l) => l.geo?.source.type === 'node' && l.geo.source.nodeId === node.id);
    if (nodeOutputs(node).some((o) => o[1] === 'geo')) {
      this.body.append(this.section('node-use', '谁在使用这个几何', [
        h('div', { class: 'muted' }, users.length ? `实体图层：${users.map((l) => l.name).join('、')}` : '还没有实体图层直接引用它'),
        h('button', { class: 'btn sm', type: 'button', onclick: () => { A.addGeoFromNode(node.id); this.app.showTab('timeline'); } }, '用此输出新建实体图层'),
      ]));
    }
  }
}

export function describe(type, v) {
  if (v === null || v === undefined) return '（无输出）';
  if (type === 'number') return typeof v === 'number' ? String(Math.round(v * 1000) / 1000) : String(v);
  if (type === 'vector' || type === 'color') return `[${v.map((x) => Math.round(x * 100) / 100).join(', ')}]`;
  if (type === 'string') return `“${String(v).slice(0, 24)}”`;
  if (type === 'field') return `${{ falloff: '距离衰减', noise: '噪声', vortex: '旋涡', mix: '混合场' }[v.type] || v.type}`;
  if (v.type === 'path') return `轮廓 ${v.contours.length} 条，${v.contours.reduce((a, c) => a + c.pts.length, 0)} 点`;
  if (v.type === 'points') return `点集 ${v.pts.length} 个`;
  return `${v.type === 'mesh2d' ? '二维网格' : '实体'}：${v.mesh.pos.length / 3} 顶点，${v.mesh.idx.length / 3} 三角形`;
}
