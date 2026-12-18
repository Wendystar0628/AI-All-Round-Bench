// 属性面板：选中图层的全部可编辑属性（变换/文字/材质/灯光/摄像机/粒子/蒙版/效果/表达式）
import { el, clear, showDialog, promptDialog } from './dom.js';
import { LAYER_TYPES, BLEND_MODES, EFFECT_TYPES, getProp, listAnimatableProps, createEffect, createMask, createShapeGroup, createPathItem, createFillItem, createStrokeItem, createTrimItem, createRepeaterItem, createMergeItem, createProp } from '../core/model.js';
import { evalProp } from '../core/eval.js';
import { setKeyAt, sortKeys } from '../core/props.js';
import { rectPath, ellipsePath, emptyPath } from '../geom/path.js';
import { createEmitter } from '../sim/particles.js';
import { createPin, createField, FIELD_TYPES } from '../sim/fields.js';
import { deepClone, uid, clamp, hexToRgba, rgbaToHex, formatTime } from '../core/util.js';

export class PropsPanel {
  constructor(app) {
    this.app = app;
    this.store = app.store;
    this.body = document.getElementById('props-body');
    this.collapsed = {};
  }

  get comp() { return this.store.activeComp; }

  refresh() {
    clear(this.body);
    const sels = this.app.selectedLayers();
    if (sels.length === 0) this.buildCompSettings();
    else if (sels.length > 1) this.buildMultiSelection(sels);
    else this.buildLayer(sels[0]);
  }

  refreshValues() {
    // 拖动时仅更新数值显示，避免重建 DOM
    this.body.querySelectorAll('input[data-prop-path]').forEach(inp => {
      const path = inp.dataset.propPath;
      const layerId = inp.dataset.layerId;
      const layer = this.comp.layers.find(l => l.id === layerId);
      if (!layer) return;
      const prop = getProp(layer, path);
      if (!prop) return;
      const v = evalProp(this.store.evalCtx, this.comp, layer, path, this.store.time);
      if (document.activeElement === inp) return;
      if (prop.type === 'number') inp.value = Math.round(v * 100) / 100;
      else if (prop.type === 'vector2' || prop.type === 'vector3') {
        const idx = parseInt(inp.dataset.vecIndex || '0');
        inp.value = Math.round((v[idx] ?? 0) * 100) / 100;
      }
    });
  }

  // ---- 通用属性行 ----
  propRow(layer, path, label, opts = {}) {
    const comp = this.comp;
    const prop = getProp(layer, path);
    if (!prop) return null;
    const t = this.store.time;
    const value = evalProp(this.store.evalCtx, comp, layer, path, t);
    const row = el('div', { class: 'prop-row' });
    // 标签（拖动微调数值）
    const labelEl = el('label', { title: label + (opts.hint ? ' — ' + opts.hint : '') }, label);
    if (prop.type === 'number' && !opts.noScrub) {
      labelEl.style.cursor = 'ew-resize';
      labelEl.addEventListener('mousedown', (e) => this.startScrub(e, layer, path, prop));
    }
    row.appendChild(labelEl);
    const val = el('div', { class: 'val' });
    // 值输入
    const mkInput = (idx) => {
      const inp = el('input', {
        type: 'number', step: prop.step || 'any',
        'data-prop-path': path, 'data-layer-id': layer.id, 'data-vec-index': idx,
      });
      if (prop.type === 'number') inp.value = Math.round(value * 100) / 100;
      else inp.value = Math.round((value[idx] ?? 0) * 100) / 100;
      if (prop.min !== undefined) inp.min = prop.min;
      if (prop.max !== undefined) inp.max = prop.max;
      inp.addEventListener('change', () => {
        const nv = parseFloat(inp.value);
        if (isNaN(nv)) return;
        this.setPropValue(layer, path, prop, idx, nv);
      });
      return inp;
    };
    if (prop.type === 'number') {
      val.appendChild(mkInput(0));
      if (prop.unit) val.appendChild(el('span', { class: 'mini-label' }, prop.unit));
    } else if (prop.type === 'vector2' || prop.type === 'vector3') {
      const wrap = el('div', { class: 'vec-inputs' });
      const dim = prop.type === 'vector2' ? 2 : 3;
      for (let i = 0; i < dim; i++) wrap.appendChild(mkInput(i));
      val.appendChild(wrap);
    } else if (prop.type === 'color') {
      const c = Array.isArray(value) ? value : hexToRgba(value);
      const inp = el('input', { type: 'color', value: rgbaToHex(c) });
      inp.addEventListener('change', () => {
        this.store.mutate('颜色', () => this.assignProp(layer, path, prop, hexToRgba(inp.value)));
        this.app.invalidateCaches(); this.app.refreshAll();
      });
      val.appendChild(inp);
    } else if (prop.type === 'enum') {
      const sel = el('select', {});
      for (const [v, label2] of prop.options || []) {
        const opt = el('option', { value: v }, label2);
        if (v === value) opt.selected = true;
        sel.appendChild(opt);
      }
      sel.addEventListener('change', () => {
        this.store.mutate('选项', () => this.assignProp(layer, path, prop, sel.value));
        this.app.invalidateCaches(); this.app.refreshAll();
      });
      val.appendChild(sel);
    } else if (prop.type === 'string') {
      const isText = path === 'text.content';
      const inp = isText
        ? el('textarea', { 'data-prop': path, rows: 2, style: { width: '100%', resize: 'vertical' } })
        : el('input', { type: 'text' });
      inp.value = value ?? '';
      inp.addEventListener('change', () => {
        this.store.mutate('文本', () => this.assignProp(layer, path, prop, inp.value));
        this.app.invalidateCaches(); this.app.refreshAll();
      });
      val.appendChild(inp);
    } else if (prop.type === 'bool') {
      const inp = el('input', { type: 'checkbox' });
      inp.checked = !!value;
      inp.addEventListener('change', () => {
        this.store.mutate('开关', () => this.assignProp(layer, path, prop, inp.checked));
        this.app.invalidateCaches(); this.app.refreshAll();
      });
      val.appendChild(inp);
    } else if (prop.type === 'path') {
      const btn = el('button', { title: '在画布上编辑路径（选择图层后显示控制点）' }, '路径 ' + ((value && value.contours || []).length) + ' 个轮廓');
      btn.addEventListener('click', () => {
        this.app.setStatus('路径可在画布上编辑（蒙版路径显示控制点）；关键帧间自动形变');
      });
      val.appendChild(btn);
      // 路径关键帧按钮
      const kfBtn = el('button', { title: '在当前时间记录路径关键帧（用于形变）' }, '◆');
      kfBtn.addEventListener('click', () => {
        this.store.mutate('路径关键帧', () => {
          const v = deepClone(evalProp(this.store.evalCtx, comp, layer, path, t) || emptyPath());
          setKeyAt(prop, t, v);
        });
        this.app.invalidateCaches(); this.app.refreshAll();
      });
      val.appendChild(kfBtn);
    }
    row.appendChild(val);
    // 秒表（开启动画）
    if (opts.animatable !== false && prop.type !== 'path') {
      const sw = el('button', { class: 'stopwatch' + (prop.animated ? ' on' : ''), title: '开/关关键帧动画' });
      sw.addEventListener('click', () => {
        this.store.mutate('切换动画', () => {
          if (prop.animated) { prop.animated = false; prop.keys = []; }
          else {
            prop.animated = true;
            const v = deepClone(evalProp(this.store.evalCtx, comp, layer, path, t));
            setKeyAt(prop, t, v);
          }
        });
        this.app.invalidateCaches(); this.app.refreshAll();
      });
      row.appendChild(sw);
      // 关键帧导航
      if (prop.animated && prop.keys.length) {
        const nav = el('div', { class: 'kf-nav' });
        const prev = el('button', { title: '上一个关键帧' }, '◀');
        prev.addEventListener('click', () => this.jumpPropKey(layer, path, prop, -1));
        const diamond = el('span', { class: 'kf-diamond', title: '当前时间添加/删除关键帧' }, '◆');
        diamond.addEventListener('click', () => {
          this.store.mutate('关键帧', () => {
            const existing = prop.keys.find(k => Math.abs(k.time - t) < 1e-4);
            if (existing) prop.keys = prop.keys.filter(k => k !== existing);
            else setKeyAt(prop, t, deepClone(evalProp(this.store.evalCtx, comp, layer, path, t)));
            if (!prop.keys.length) prop.animated = false;
          });
          this.app.invalidateCaches(); this.app.refreshAll();
        });
        const next = el('button', { title: '下一个关键帧' }, '▶');
        next.addEventListener('click', () => this.jumpPropKey(layer, path, prop, 1));
        nav.appendChild(prev); nav.appendChild(diamond); nav.appendChild(next);
        row.appendChild(nav);
      }
      // 表达式按钮
      const fx = el('button', { class: 'fx-btn' + (prop.exprOn ? ' on' : ''), title: '表达式' }, 'fx');
      fx.addEventListener('click', () => this.toggleExpr(row, layer, path, prop));
      row.appendChild(fx);
      row._exprCtx = { layer, path, prop };
    }
    return row;
  }

  assignProp(layer, path, prop, value) {
    const t = this.store.time;
    if (prop.animated && !prop.exprOn) setKeyAt(prop, t, value);
    else prop.value = value;
    this.store.touch();
  }

  setPropValue(layer, path, prop, idx, nv) {
    this.store.mutate('编辑属性', () => {
      const t = this.store.time;
      let cur = deepClone(evalProp(this.store.evalCtx, this.comp, layer, path, t));
      if (prop.type === 'number') cur = nv;
      else { cur = Array.isArray(cur) ? cur : [0, 0]; cur[idx] = nv; }
      this.assignProp(layer, path, prop, cur);
    });
    this.app.invalidateCaches();
    this.app.markDirty();
    if (this.app.timeline) this.app.timeline.refresh();
  }

  startScrub(e, layer, path, prop) {
    e.preventDefault();
    const startX = e.clientX;
    const startVal = evalProp(this.store.evalCtx, this.comp, layer, path, this.store.time) || 0;
    this.store.beginAction('微调数值');
    const move = (ev) => {
      const dx = ev.clientX - startX;
      const nv = Math.round((startVal + dx * (prop.step || 1)) * 100) / 100;
      this.store.mutate || null;
      const t = this.store.time;
      if (prop.animated && !prop.exprOn) setKeyAt(prop, t, nv); else prop.value = nv;
      this.store.touch();
      this.app.markDirty();
      this.refreshValues();
    };
    const up = () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
      this.store.endAction();
      this.app.invalidateCaches();
      this.app.refreshAll();
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  }

  jumpPropKey(layer, path, prop, dir) {
    const t = this.store.time;
    let best = null;
    for (const k of prop.keys) {
      if (dir > 0 && k.time > t + 1e-4) { if (best === null || k.time < best) best = k.time; }
      if (dir < 0 && k.time < t - 1e-4) { if (best === null || k.time > best) best = k.time; }
    }
    if (best !== null) { this.store.setTime(best); this.app.refreshTransport(); }
  }

  toggleExpr(row, layer, path, prop) {
    const existing = row.parentNode.querySelector('.expr-box[data-for="' + path + '"]');
    if (existing) { existing.remove(); return; }
    const box = el('div', { class: 'expr-box', 'data-for': path });
    const ta = el('textarea', { spellcheck: 'false', placeholder: '例如: value + wiggle(5, 20) 或 linear(time, 0, 1, 0, 100)' });
    ta.value = prop.expr || '';
    const apply = el('button', {}, '应用');
    const status = el('div', {});
    const doApply = () => {
      this.store.mutate('表达式', () => {
        prop.expr = ta.value;
        prop.exprOn = ta.value.trim().length > 0;
      });
      this.app.invalidateCaches();
      this.app.refreshAll();
      // 显示错误
      setTimeout(() => {
        const err = this.store.evalCtx.errors.get(prop.id);
        clear(status);
        if (err) status.appendChild(el('div', { class: 'expr-error' }, '⚠ ' + err.msg + '（已回退关键帧值）'));
        else if (prop.exprOn) status.appendChild(el('div', { class: 'expr-ok' }, '✓ 表达式生效'));
      }, 80);
    };
    apply.addEventListener('click', doApply);
    ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); doApply(); } e.stopPropagation(); });
    box.appendChild(ta);
    box.appendChild(el('div', { style: { display: 'flex', gap: '4px', marginTop: '3px' } }, apply,
      el('button', { onclick: () => { ta.value = ''; doApply(); } }, '清除')));
    box.appendChild(status);
    row.insertAdjacentElement('afterend', box);
    ta.focus();
    // 初始错误显示
    const err = this.store.evalCtx.errors.get(prop.id);
    if (err) status.appendChild(el('div', { class: 'expr-error' }, '⚠ ' + err.msg));
  }

  section(title, key, ...children) {
    const collapsed = !!this.collapsed[key];
    const sec = el('div', { class: 'prop-section' + (collapsed ? ' collapsed' : '') });
    const titleEl = el('div', { class: 'sec-title' },
      el('span', { class: 'arrow' }, collapsed ? '▸' : '▾'),
      el('span', {}, title));
    titleEl.addEventListener('click', () => {
      this.collapsed[key] = !this.collapsed[key];
      sec.classList.toggle('collapsed');
      titleEl.querySelector('.arrow').textContent = this.collapsed[key] ? '▸' : '▾';
    });
    const bodyEl = el('div', { class: 'sec-body' }, ...children.flat().filter(Boolean));
    sec.appendChild(titleEl);
    sec.appendChild(bodyEl);
    return sec;
  }

  // ---- 无选择：合成设置 ----
  buildCompSettings() {
    const comp = this.comp;
    if (!comp) {
      this.body.appendChild(el('div', { class: 'hint-text' }, '没有合成。使用「合成 → 新建合成」创建。'));
      return;
    }
    this.body.appendChild(this.section('合成设置', 'comp', 
      this.simpleRow('名称', el('input', { type: 'text', value: comp.name, onchange: (e) => { this.store.mutate('合成名', () => comp.name = e.target.value); this.app.refreshAll(); } })),
      this.simpleRow('尺寸', el('span', {}, `${comp.width} × ${comp.height}`)),
      this.simpleRow('帧率', el('span', {}, comp.fps + ' fps')),
      this.simpleRow('时长', el('span', {}, comp.duration + ' 秒')),
      this.simpleRow('背景色', el('input', { type: 'color', value: comp.bg, onchange: (e) => { this.store.mutate('背景色', () => comp.bg = e.target.value); this.app.invalidateCaches(); this.app.markDirty(); } })),
      this.simpleRow('运动模糊', el('input', { type: 'checkbox', checked: comp.motionBlur.on ? 'checked' : null, onchange: (e) => { this.store.mutate('运动模糊', () => comp.motionBlur.on = e.target.checked); this.app.invalidateCaches(); this.app.markDirty(); } })),
      this.simpleRow('快门角度', el('input', { type: 'number', value: comp.motionBlur.shutterAngle, style: { width: '70px' }, onchange: (e) => { this.store.mutate('快门', () => comp.motionBlur.shutterAngle = parseFloat(e.target.value) || 180); this.app.invalidateCaches(); this.app.markDirty(); } })),
      el('div', { style: { marginTop: '6px' } }, el('button', { onclick: () => this.app.runCommand('comp-settings') }, '更多设置…')),
    ));
    // 空间场列表
    const fieldRows = (comp.fields || []).map((f, i) => {
      return el('div', { class: 'item-row' },
        el('span', { class: 'name', onclick: () => this.editField(f) }, `${f.name}（${FIELD_TYPES[f.type]?.label || f.type}）`),
        el('span', { class: 'acts' },
          el('button', { title: '显示/隐藏', onclick: () => { this.store.mutate('场显示', () => f.visible = !f.visible); this.app.markDirty(); } }, f.visible ? '◉' : '○'),
          el('button', { title: '删除', onclick: () => { this.store.mutate('删除场', () => comp.fields.splice(i, 1)); this.app.invalidateCaches(); this.app.refreshAll(); } }, '✕')));
    });
    this.body.appendChild(this.section('空间场（' + (comp.fields || []).length + '）', 'fields',
      ...fieldRows,
      el('div', { class: 'hint-text' }, '使用左侧「◎ 场」工具在画布上拖出新场；场同时影响几何顶点与粒子运动。点击场名称编辑参数。')));
    // 图层统计
    this.body.appendChild(this.section('图层', 'layers',
      el('div', { class: 'hint-text' }, `共 ${comp.layers.length} 个图层。在图层菜单中选择类型新建，或用左侧工具在画布上绘制。`)));
  }

  editField(f) {
    const comp = this.comp;
    const body = el('div', {});
    const mkRow = (label, input) => el('div', { class: 'modal-row' }, el('label', {}, label), input);
    const nameInp = el('input', { type: 'text', value: f.name });
    const typeSel = el('select', {});
    for (const [k, def] of Object.entries(FIELD_TYPES)) {
      const o = el('option', { value: k }, def.label);
      if (k === f.type) o.selected = true;
      typeSel.appendChild(o);
    }
    const radiusInp = el('input', { type: 'number', value: f.radius.value });
    const strengthInp = el('input', { type: 'number', value: f.strength.value, step: '0.1' });
    body.appendChild(mkRow('名称', nameInp));
    body.appendChild(mkRow('类型', typeSel));
    body.appendChild(mkRow('范围', radiusInp));
    body.appendChild(mkRow('强度', strengthInp));
    body.appendChild(el('div', { class: 'hint-text' }, '位置/范围/强度均可在属性面板中打关键帧动画（选中引用该场的图层后，场参数显示在「空间场」段）。'));
    showDialog({
      title: '编辑空间场', body,
      buttons: [{ label: '取消', value: false }, { label: '应用', primary: true, value: true }],
    }).then(ok => {
      if (!ok) return;
      this.store.mutate('编辑场', () => {
        f.name = nameInp.value;
        f.type = typeSel.value;
        f.radius.value = parseFloat(radiusInp.value) || 200;
        f.strength.value = parseFloat(strengthInp.value) || 0;
      });
      this.app.invalidateCaches();
      this.app.refreshAll();
    });
  }

  simpleRow(label, input) {
    return el('div', { class: 'prop-row' }, el('label', {}, label), el('div', { class: 'val' }, input));
  }

  buildMultiSelection(sels) {
    this.body.appendChild(el('div', { class: 'hint-text' }, `已选择 ${sels.length} 个图层：`));
    for (const l of sels) {
      this.body.appendChild(el('div', { class: 'item-row' },
        el('span', { class: 'ic' }, LAYER_TYPES[l.type]?.icon || '◆'),
        el('span', { class: 'name' }, l.name)));
    }
    this.body.appendChild(el('div', { style: { display: 'flex', gap: '4px', marginTop: '8px', flexWrap: 'wrap' } },
      el('button', { onclick: () => this.app.runCommand('duplicate-layer') }, '复制'),
      el('button', { onclick: () => this.app.runCommand('delete-layer') }, '删除'),
      el('button', { onclick: () => this.app.runCommand('precompose') }, '预合成')));
    // 通用属性（混合模式等）
    const first = sels[0];
    this.body.appendChild(this.section('通用', 'multi-common',
      this.simpleRow('混合模式', (() => {
        const sel = el('select', {});
        for (const [v, label] of BLEND_MODES) {
          const o = el('option', { value: v }, label);
          if (v === first.blend) o.selected = true;
          sel.appendChild(o);
        }
        sel.addEventListener('change', () => {
          this.store.mutate('混合模式', () => sels.forEach(l => l.blend = sel.value));
          this.app.refreshAll();
        });
        return sel;
      })()),
      this.simpleRow('运动模糊', el('input', { type: 'checkbox', checked: first.motionBlur ? 'checked' : null, onchange: (e) => { this.store.mutate('运动模糊', () => sels.forEach(l => l.motionBlur = e.target.checked)); this.app.invalidateCaches(); this.app.refreshAll(); } })),
    ));
  }

  // ---- 单图层 ----
  buildLayer(layer) {
    const comp = this.comp;
    const t = this.store.time;
    // 头部：名称与类型
    const nameInput = el('input', { type: 'text', value: layer.name, style: { width: '100%' } });
    nameInput.addEventListener('change', () => {
      this.store.mutate('重命名', () => layer.name = nameInput.value);
      this.app.refreshAll();
    });
    this.body.appendChild(el('div', { style: { marginBottom: '6px' } },
      el('div', { style: { display: 'flex', gap: '6px', alignItems: 'center' } },
        el('span', { class: 'badge' }, LAYER_TYPES[layer.type]?.label || layer.type),
        el('span', { style: { flex: '1' } }, nameInput))));
    // 变换
    const tRows = [
      this.propRow(layer, 'transform.anchor', '锚点'),
      this.propRow(layer, 'transform.position', '位置'),
      layer.is3D ? this.propRow(layer, 'transform.positionZ', 'Z 位置') : null,
      this.propRow(layer, 'transform.scale', '缩放'),
      layer.is3D ? this.propRow(layer, 'transform.scaleZ', 'Z 缩放') : null,
      this.propRow(layer, 'transform.rotation', '旋转'),
      layer.is3D ? this.propRow(layer, 'transform.rotationX', 'X 旋转') : null,
      layer.is3D ? this.propRow(layer, 'transform.rotationY', 'Y 旋转') : null,
      this.propRow(layer, 'transform.opacity', '不透明度'),
    ];
    this.body.appendChild(this.section('变换', 'transform-' + layer.id, ...tRows));
    // 类型专属
    this.buildTypeSection(layer);
    // 蒙版
    this.buildMasksSection(layer);
    // 效果
    this.buildEffectsSection(layer);
    // 通用开关
    this.body.appendChild(this.section('图层开关', 'flags-' + layer.id,
      this.simpleRow('混合模式', (() => {
        const sel = el('select', {});
        for (const [v, label] of BLEND_MODES) {
          const o = el('option', { value: v }, label);
          if (v === layer.blend) o.selected = true;
          sel.appendChild(o);
        }
        sel.addEventListener('change', () => { this.store.mutate('混合模式', () => layer.blend = sel.value); this.app.invalidateCaches(); this.app.refreshAll(); });
        return sel;
      })()),
      this.simpleRow('三维图层', el('input', { type: 'checkbox', checked: layer.is3D ? 'checked' : null, onchange: (e) => { this.store.mutate('三维', () => layer.is3D = e.target.checked); this.app.invalidateCaches(); this.app.refreshAll(); } })),
      this.simpleRow('运动模糊', el('input', { type: 'checkbox', checked: layer.motionBlur ? 'checked' : null, onchange: (e) => { this.store.mutate('运动模糊', () => layer.motionBlur = e.target.checked); this.app.invalidateCaches(); this.app.refreshAll(); } })),
      this.simpleRow('屏幕空间', el('input', { type: 'checkbox', checked: layer.screenSpace ? 'checked' : null, onchange: (e) => { this.store.mutate('屏幕空间', () => layer.screenSpace = e.target.checked); this.app.invalidateCaches(); this.app.refreshAll(); } })),
      this.simpleRow('入点', el('input', { type: 'number', step: '0.1', value: Math.round(layer.inPoint * 100) / 100, style: { width: '80px' }, onchange: (e) => { this.store.mutate('入点', () => layer.inPoint = parseFloat(e.target.value) || 0); this.app.invalidateCaches(); this.app.refreshAll(); } })),
      this.simpleRow('出点', el('input', { type: 'number', step: '0.1', value: Math.round(layer.outPoint * 100) / 100, style: { width: '80px' }, onchange: (e) => { this.store.mutate('出点', () => layer.outPoint = parseFloat(e.target.value) || 0); this.app.invalidateCaches(); this.app.refreshAll(); } })),
      this.simpleRow('父级', (() => {
        const sel = el('select', {});
        sel.appendChild(el('option', { value: '' }, '（无）'));
        for (const l of comp.layers) {
          if (l.id === layer.id) continue;
          const o = el('option', { value: l.id }, l.name);
          if (l.id === layer.parent) o.selected = true;
          sel.appendChild(o);
        }
        sel.addEventListener('change', () => this.app.setParent(sel.value || null));
        return sel;
      })()),
    ));
  }

  buildTypeSection(layer) {
    const t = this.store.time;
    switch (layer.type) {
      case 'shape': this.buildShapeSection(layer); break;
      case 'text': this.buildTextSection(layer); break;
      case 'precomp': {
        const sel = el('select', {});
        for (const c of this.store.project.comps) {
          const o = el('option', { value: c.id }, c.name);
          if (c.id === layer.refComp) o.selected = true;
          sel.appendChild(o);
        }
        sel.addEventListener('change', () => { this.store.mutate('引用合成', () => layer.refComp = sel.value); this.app.invalidateCaches(); this.app.refreshAll(); });
        this.body.appendChild(this.section('预合成', 'precomp-' + layer.id,
          this.simpleRow('引用合成', sel),
          this.propRow(layer, 'timeRemap', '时间重映射'),
          el('div', { class: 'hint-text' }, '时间重映射打关键帧可实现变速、倒放（递减值）与定格（持平成值）。')),
        );
        break;
      }
      case 'solid3d': {
        const srcSel = el('select', {});
        for (const [v, label] of [['text', '文字图层'], ['shape', '形状图层'], ['self', '自绘路径']]) {
          const o = el('option', { value: v }, label);
          if (v === layer.solid.sourceType.value) o.selected = true;
          srcSel.appendChild(o);
        }
        srcSel.addEventListener('change', () => { this.store.mutate('源类型', () => layer.solid.sourceType.value = srcSel.value); this.app.invalidateCaches(); this.app.refreshAll(); });
        const layerSel = el('select', {});
        layerSel.appendChild(el('option', { value: '' }, '（选择源图层）'));
        for (const l of this.comp.layers) {
          if (l.id === layer.id) continue;
          if (l.type !== 'text' && l.type !== 'shape') continue;
          const o = el('option', { value: l.name }, l.name + '（' + LAYER_TYPES[l.type].label + '）');
          if (l.name === layer.solid.sourceLayer.value) o.selected = true;
          layerSel.appendChild(o);
        }
        layerSel.addEventListener('change', () => { this.store.mutate('源图层', () => layer.solid.sourceLayer.value = layerSel.value); this.app.invalidateCaches(); this.app.refreshAll(); });
        const pinRows = (layer.pins || []).map((pin, i) => el('div', { class: 'item-row' },
          el('span', { class: 'name' }, pin.name),
          el('span', { class: 'acts' },
            el('button', { onclick: () => { this.store.mutate('删除图钉', () => layer.pins.splice(i, 1)); this.app.invalidateCaches(); this.app.refreshAll(); } }, '✕'))));
        const fieldRows = (this.comp.fields || []).map(f => {
          const checked = (layer.fields || []).includes(f.id);
          return el('label', { class: 'chk', style: { display: 'block', padding: '2px 0' } },
            el('input', { type: 'checkbox', checked: checked ? 'checked' : null, onchange: (e) => {
              this.store.mutate('场影响', () => {
                layer.fields = layer.fields || [];
                if (e.target.checked) { if (!layer.fields.includes(f.id)) layer.fields.push(f.id); }
                else layer.fields = layer.fields.filter(id => id !== f.id);
              });
              this.app.invalidateCaches(); this.app.refreshAll();
            } }),
            ' ' + f.name);
        });
        this.body.appendChild(this.section('三维实体', 'solid-' + layer.id,
          this.simpleRow('源类型', srcSel),
          this.simpleRow('源图层', layerSel),
          this.propRow(layer, 'solid.depth', '挤出深度'),
          this.propRow(layer, 'solid.bevelSize', '倒角大小'),
          this.propRow(layer, 'solid.bevelThickness', '倒角厚度'),
          this.propRow(layer, 'solid.bend', '弯曲'),
          this.propRow(layer, 'solid.twist', '扭转'),
          this.simpleRow('投射阴影', el('input', { type: 'checkbox', checked: layer.castShadow ? 'checked' : null, onchange: (e) => { this.store.mutate('投射阴影', () => layer.castShadow = e.target.checked); this.app.invalidateCaches(); this.app.markDirty(); } })),
          this.simpleRow('接收阴影', el('input', { type: 'checkbox', checked: layer.receiveShadow ? 'checked' : null, onchange: (e) => { this.store.mutate('接收阴影', () => layer.receiveShadow = e.target.checked); this.app.invalidateCaches(); this.app.markDirty(); } })),
        ));
        this.body.appendChild(this.section('材质', 'material-' + layer.id,
          this.propRow(layer, 'material.baseColor', '基础色'),
          this.propRow(layer, 'material.metalness', '金属度'),
          this.propRow(layer, 'material.roughness', '粗糙度'),
          this.propRow(layer, 'material.emissionColor', '发光颜色'),
          this.propRow(layer, 'material.emissionIntensity', '发光强度'),
          this.propRow(layer, 'material.opacity', '不透明度'),
        ));
        this.body.appendChild(this.section('变形（图钉 ' + (layer.pins || []).length + '）', 'pins-' + layer.id,
          ...pinRows,
          el('div', { class: 'hint-text' }, '用左侧「📌 图钉」工具在实体上点击添加图钉；图钉位置/旋转/缩放可打关键帧。')),
        );
        this.body.appendChild(this.section('空间场影响', 'fields-' + layer.id, ...fieldRows,
          el('div', { class: 'hint-text' }, '勾选的场同时作用于本实体顶点与粒子运动。')));
        break;
      }
      case 'camera': {
        this.body.appendChild(this.section('摄像机', 'camera-' + layer.id,
          this.propRow(layer, 'camera.pointOfInterest', '目标点'),
          this.propRow(layer, 'camera.fov', '视角'),
          this.propRow(layer, 'camera.focusDistance', '对焦距离'),
          this.propRow(layer, 'camera.aperture', '光圈'),
          el('div', { class: 'hint-text' }, '位置使用「变换 → 位置 / Z 位置」。景深由可见表面实际深度决定。')));
        break;
      }
      case 'light': {
        this.body.appendChild(this.section('灯光', 'light-' + layer.id,
          this.propRow(layer, 'light.lightType', '类型'),
          this.propRow(layer, 'light.color', '颜色'),
          this.propRow(layer, 'light.intensity', '强度'),
          this.propRow(layer, 'light.direction', '方向'),
          this.propRow(layer, 'light.range', '范围'),
          this.propRow(layer, 'light.castShadow', '投射阴影'),
          el('div', { class: 'hint-text' }, '点光源位置使用「变换 → 位置 / Z 位置」。至少一个平行光可投射真实阴影。')));
        break;
      }
      case 'particle': this.buildParticleSection(layer); break;
      case 'audio': {
        this.body.appendChild(this.section('音色', 'audio-' + layer.id,
          this.propRow(layer, 'audio.synth', '音色'),
          this.propRow(layer, 'audio.freq', '频率'),
          this.propRow(layer, 'audio.gain', '增益'),
          this.propRow(layer, 'audio.attack', '起音'),
          this.propRow(layer, 'audio.decay', '衰减'),
          this.propRow(layer, 'audio.filterFreq', '滤波频率'),
          this.propRow(layer, 'audio.triggers', '触发时刻'),
          el('div', { style: { marginTop: '4px' } },
            el('button', { onclick: () => { if (this.app.audio) this.app.audio.preview(layer); } }, '▶ 试听')),
          el('div', { class: 'hint-text' }, '触发时刻填写秒数，逗号分隔（如 6.8,8.4,10.0）；一击类音色在每个触发点发声。')));
        break;
      }
      case 'node': {
        this.body.appendChild(this.section('节点图层', 'node-' + layer.id,
          this.propRow(layer, 'nodeDisplay.mode', '显示模式'),
          this.propRow(layer, 'nodeDisplay.color', '颜色'),
          this.propRow(layer, 'nodeDisplay.lineWidth', '线宽'),
          el('div', { style: { marginTop: '4px' } },
            el('button', { class: 'primary', onclick: () => { this.app.setBottomTab('node'); } }, '打开节点编辑器')),
          el('div', { class: 'hint-text' }, '节点图的几何输出可同时供显示、粒子发射与碰撞使用。')));
        break;
      }
      case 'adjustment': {
        this.body.appendChild(this.section('调整图层', 'adj-' + layer.id,
          el('div', { class: 'hint-text' }, '调整图层对下方所有图层的合成结果应用自身效果，范围受自身蒙版、不透明度与入出点限制。在下方「效果」段添加效果。')));
        break;
      }
      case 'null': {
        this.body.appendChild(this.section('空对象', 'null-' + layer.id,
          el('div', { class: 'hint-text' }, '空对象不渲染内容，常用作父级控制器或表达式引用目标（如 thisComp.layer("控制器").transform.rotation）。')));
        break;
      }
    }
  }

  buildShapeSection(layer) {
    const groups = layer.content.groups;
    if (layer.strokeFromText) {
      const cfg = layer.strokeFromText;
      const trimRows = (cfg.trims || []).map((trim, i) =>
        el('div', { style: { border: '1px solid #3a3f4d', borderRadius: '4px', padding: '4px', marginBottom: '4px' } },
          el('div', { style: { color: '#9aa0ae', marginBottom: '2px' } }, '笔 ' + (i + 1)),
          this.propRow(layer, `strokeFromText.trims.${i}.start`, '起点 %'),
          this.propRow(layer, `strokeFromText.trims.${i}.end`, '终点 %'),
          this.propRow(layer, `strokeFromText.trims.${i}.offset`, '偏移')));
      this.body.appendChild(this.section('笔画派生（随文字源自动重生成）', 'strokeFromText-' + layer.id,
        this.simpleRow('文字源', el('span', {}, cfg.sourceLayer)),
        this.simpleRow('分块数', el('span', {}, String(cfg.chunkCount))),
        this.propRow(layer, 'strokeFromText.strokeColor', '笔画颜色'),
        this.propRow(layer, 'strokeFromText.strokeWidth', '笔画宽度'),
        this.propRow(layer, 'strokeFromText.strokeOpacity', '不透明度'),
        ...trimRows,
        el('div', { class: 'hint-text' }, '笔画分块由文字源的字形轮廓按弧长切分生成；修改「字源」文字内容后，笔画、字块、节点分布与火星全部按新字重新生成。')));
      return;
    }
    const groupEls = groups.map((g, gi) => {
      const itemEls = g.items.map((item, ii) => {
        const path = `content.groups.${gi}.items.${ii}`;
        let rowContent;
        if (item.kind === 'path') {
          rowContent = [this.propRow(layer, path + '.path', '路径')];
        } else if (item.kind === 'fill') {
          rowContent = [this.propRow(layer, path + '.color', '颜色'), this.propRow(layer, path + '.opacity', '不透明度')];
        } else if (item.kind === 'stroke') {
          rowContent = [this.propRow(layer, path + '.color', '颜色'), this.propRow(layer, path + '.width', '宽度'), this.propRow(layer, path + '.opacity', '不透明度')];
        } else if (item.kind === 'trim') {
          rowContent = [this.propRow(layer, path + '.start', '起点 %'), this.propRow(layer, path + '.end', '终点 %'), this.propRow(layer, path + '.offset', '偏移')];
        } else if (item.kind === 'repeater') {
          rowContent = [this.propRow(layer, path + '.copies', '副本数'), this.propRow(layer, path + '.offset', '偏移'), this.propRow(layer, path + '.rotation', '旋转'), this.propRow(layer, path + '.scale', '缩放')];
        } else if (item.kind === 'merge') {
          rowContent = [this.propRow(layer, path + '.op', '运算')];
        }
        const names = { path: '路径', fill: '填充', stroke: '描边', trim: '修剪路径', repeater: '重复器', merge: '合并路径' };
        return el('div', { style: { border: '1px solid #3a3f4d', borderRadius: '4px', padding: '4px', marginBottom: '4px' } },
          el('div', { style: { display: 'flex', alignItems: 'center', gap: '4px', marginBottom: '2px' } },
            el('span', { style: { flex: '1', color: '#9aa0ae' } }, names[item.kind] || item.kind),
            el('button', { style: { padding: '0 6px', fontSize: '10px' }, title: '上移', onclick: () => {
              if (ii === 0) return;
              this.store.mutate('项目排序', () => { const arr = g.items; [arr[ii - 1], arr[ii]] = [arr[ii], arr[ii - 1]]; });
              this.app.invalidateCaches(); this.app.refreshAll();
            } }, '↑'),
            el('button', { style: { padding: '0 6px', fontSize: '10px' }, title: '下移', onclick: () => {
              if (ii >= g.items.length - 1) return;
              this.store.mutate('项目排序', () => { const arr = g.items; [arr[ii + 1], arr[ii]] = [arr[ii], arr[ii + 1]]; });
              this.app.invalidateCaches(); this.app.refreshAll();
            } }, '↓'),
            el('button', { style: { padding: '0 6px', fontSize: '10px' }, onclick: () => {
              this.store.mutate('删除项目', () => g.items.splice(ii, 1));
              this.app.invalidateCaches(); this.app.refreshAll();
            } }, '✕')),
          ...rowContent);
      });
      const addMenu = el('select', { style: { width: '100%' } },
        el('option', { value: '' }, '＋ 添加项目…'),
        el('option', { value: 'path' }, '路径'),
        el('option', { value: 'fill' }, '填充'),
        el('option', { value: 'stroke' }, '描边'),
        el('option', { value: 'trim' }, '修剪路径'),
        el('option', { value: 'repeater' }, '重复器'),
        el('option', { value: 'merge' }, '合并路径（布尔）'));
      addMenu.addEventListener('change', () => {
        const v = addMenu.value;
        if (!v) return;
        this.store.mutate('添加形状项目', () => {
          if (v === 'path') g.items.unshift(createPathItem(rectPath(-50, -50, 100, 100), '矩形路径'));
          else if (v === 'fill') g.items.push(createFillItem('#e8a33d'));
          else if (v === 'stroke') g.items.push(createStrokeItem('#ffe9c8', 6));
          else if (v === 'trim') g.items.push(createTrimItem());
          else if (v === 'repeater') g.items.push(createRepeaterItem());
          else if (v === 'merge') g.items.push(createMergeItem('union'));
        });
        this.app.invalidateCaches(); this.app.refreshAll();
      });
      return el('div', { style: { border: '1px solid #3a3f4d', borderRadius: '4px', padding: '6px', marginBottom: '6px' } },
        el('div', { style: { display: 'flex', alignItems: 'center', gap: '4px', marginBottom: '4px' } },
          el('span', { style: { flex: '1', fontWeight: 'bold' } }, g.name),
          el('button', { style: { padding: '0 6px', fontSize: '10px' }, onclick: () => {
            this.store.mutate('删除组', () => groups.splice(gi, 1));
            this.app.invalidateCaches(); this.app.refreshAll();
          } }, '✕')),
        ...itemEls,
        addMenu);
    });
    this.body.appendChild(this.section('形状内容', 'shape-' + layer.id,
      ...groupEls,
      el('div', { style: { marginTop: '4px' } },
        el('button', { onclick: () => {
          this.store.mutate('新建组', () => groups.push(createShapeGroup('组 ' + (groups.length + 1))));
          this.app.refreshAll();
        } }, '＋ 新建组')),
      el('div', { class: 'hint-text' }, '项目自上而下生效：路径在上，填充/描边/修剪/重复器/合并路径作用于其上方的路径。合并路径对任意两个形状做布尔运算。')));
  }

  buildTextSection(layer) {
    const textRows = [
      this.propRow(layer, 'text.content', '文字'),
      this.propRow(layer, 'text.fontFamily', '字体'),
      this.propRow(layer, 'text.fontSize', '字号'),
      this.propRow(layer, 'text.fontWeight', '字重'),
      this.propRow(layer, 'text.lineHeight', '行距'),
      this.propRow(layer, 'text.letterSpacing', '字距'),
      this.propRow(layer, 'text.align', '对齐'),
      this.propRow(layer, 'text.color', '颜色'),
    ];
    const animEls = (layer.text.animators || []).map((anim, ai) => {
      const base = `text.animators.${ai}`;
      const propRows = [];
      for (const pk of ['opacity', 'position', 'rotation', 'scale']) {
        const p = anim.properties[pk];
        if (!p) continue;
        const names = { opacity: '不透明度', position: '位置', rotation: '旋转', scale: '缩放' };
        propRows.push(el('div', { class: 'prop-row' },
          el('label', {}, names[pk]),
          el('div', { class: 'val' },
            el('input', { type: 'checkbox', checked: p.on ? 'checked' : null, onchange: (e) => { this.store.mutate('动画器', () => p.on = e.target.checked); this.app.invalidateCaches(); this.app.markDirty(); } }),
            this.propRow(layer, `${base}.properties.${pk}.amount`, '', { noScrub: false }))));
      }
      return el('div', { style: { border: '1px solid #3a3f4d', borderRadius: '4px', padding: '6px', marginBottom: '6px' } },
        el('div', { style: { display: 'flex', gap: '4px', alignItems: 'center', marginBottom: '4px' } },
          el('span', { style: { flex: '1', fontWeight: 'bold' } }, anim.name || '动画器'),
          el('button', { style: { padding: '0 6px', fontSize: '10px' }, onclick: () => {
            this.store.mutate('删除动画器', () => layer.text.animators.splice(ai, 1));
            this.app.invalidateCaches(); this.app.refreshAll();
          } }, '✕')),
        this.simpleRow('范围单位', (() => {
          const sel = el('select', {});
          for (const [v, label] of [['char', '字'], ['word', '词'], ['line', '行']]) {
            const o = el('option', { value: v }, label);
            if (v === anim.unit) o.selected = true;
            sel.appendChild(o);
          }
          sel.addEventListener('change', () => { this.store.mutate('动画器单位', () => anim.unit = sel.value); this.app.invalidateCaches(); this.app.markDirty(); });
          return sel;
        })()),
        this.propRow(layer, base + '.start', '起点'),
        this.propRow(layer, base + '.end', '终点'),
        this.propRow(layer, base + '.offset', '偏移'),
        this.propRow(layer, base + '.softness', '软边'),
        ...propRows);
    });
    this.body.appendChild(this.section('文字', 'text-' + layer.id, ...textRows));
    this.body.appendChild(this.section('文字动画器（' + (layer.text.animators || []).length + '）', 'anim-' + layer.id,
      ...animEls,
      el('div', { style: { marginTop: '4px' } },
        el('button', { onclick: () => {
          this.store.mutate('添加动画器', () => {
            layer.text.animators = layer.text.animators || [];
            layer.text.animators.push({
              id: uid('anim'), name: '动画器 ' + (layer.text.animators.length + 1), enabled: true, unit: 'char',
              start: createProp('number', 0, { name: '起点' }),
              end: createProp('number', 99, { name: '终点' }),
              offset: createProp('number', 0, { name: '偏移' }),
              softness: createProp('number', 2, { name: '软边' }),
              properties: {
                opacity: { on: true, amount: createProp('number', 0, { name: '不透明度', min: 0, max: 100 }) },
                position: { on: false, amount: createProp('vector2', [0, 0], { name: '位移' }) },
                rotation: { on: false, amount: createProp('number', 0, { name: '旋转' }) },
                scale: { on: false, amount: createProp('number', 100, { name: '缩放' }) },
              },
            });
          });
          this.app.refreshAll();
        } }, '＋ 添加动画器')),
      el('div', { class: 'hint-text' }, '动画器按字/词/行选择范围，以起点、终点、偏移与软边控制，字符绕自身中心变化。字形轮廓可转为几何参与形变与三维挤出（见三维实体的源设置）。')));
  }

  buildParticleSection(layer) {
    const P = layer.particles;
    const emitterEls = (P.emitters || []).map((em, ei) => {
      const base = `particles.emitters.${ei}`;
      return el('div', { style: { border: '1px solid #3a3f4d', borderRadius: '4px', padding: '6px', marginBottom: '6px' } },
        el('div', { style: { display: 'flex', gap: '4px', alignItems: 'center', marginBottom: '4px' } },
          el('span', { style: { flex: '1', fontWeight: 'bold' } }, em.name),
          el('button', { style: { padding: '0 6px', fontSize: '10px' }, onclick: () => {
            this.store.mutate('删除发射器', () => P.emitters.splice(ei, 1));
            this.app.invalidateCaches(); this.app.refreshAll();
          } }, '✕')),
        this.propRow(layer, base + '.type', '类型'),
        this.propRow(layer, base + '.sourceLayer', '源图层名'),
        this.propRow(layer, base + '.position', '位置'),
        this.propRow(layer, base + '.positionZ', 'Z 位置'),
        this.propRow(layer, base + '.rate', '速率/秒'),
        this.propRow(layer, base + '.velocity', '初速度'),
        this.propRow(layer, base + '.spread', '扩散'),
        this.propRow(layer, base + '.motionFactor', '跟随运动'),
        this.propRow(layer, base + '.sizeScale', '大小系数'));
    });
    const targetRows = (this.comp.layers || []).filter(l => l.id !== layer.id && (l.type === 'solid3d' || l.type === 'node' || l.type === 'shape')).map(l => {
      const checked = (P.collision.targets || []).includes(l.id);
      return el('label', { class: 'chk', style: { display: 'block', padding: '2px 0' } },
        el('input', { type: 'checkbox', checked: checked ? 'checked' : null, onchange: (e) => {
          this.store.mutate('碰撞目标', () => {
            P.collision.targets = P.collision.targets || [];
            if (e.target.checked) { if (!P.collision.targets.includes(l.id)) P.collision.targets.push(l.id); }
            else P.collision.targets = P.collision.targets.filter(id => id !== l.id);
          });
          this.app.invalidateCaches(); this.app.refreshAll();
        } }),
        ' ' + l.name);
    });
    const fieldRows = (this.comp.fields || []).map(f => {
      const checked = (P.fields || []).includes(f.id);
      return el('label', { class: 'chk', style: { display: 'block', padding: '2px 0' } },
        el('input', { type: 'checkbox', checked: checked ? 'checked' : null, onchange: (e) => {
          this.store.mutate('粒子场', () => {
            P.fields = P.fields || [];
            if (e.target.checked) { if (!P.fields.includes(f.id)) P.fields.push(f.id); }
            else P.fields = P.fields.filter(id => id !== f.id);
          });
          this.app.invalidateCaches(); this.app.refreshAll();
        } }),
        ' ' + f.name);
    });
    this.body.appendChild(this.section('发射器（' + (P.emitters || []).length + '）', 'emitters-' + layer.id,
      ...emitterEls,
      el('div', { style: { marginTop: '4px' } },
        el('button', { onclick: () => {
          this.store.mutate('添加发射器', () => { P.emitters = P.emitters || []; P.emitters.push(createEmitter('发射器 ' + (P.emitters.length + 1))); });
          this.app.refreshAll();
        } }, '＋ 添加发射器'))));
    this.body.appendChild(this.section('粒子参数', 'pparams-' + layer.id,
      this.propRow(layer, 'particles.gravity', '重力'),
      this.propRow(layer, 'particles.drag', '阻力'),
      this.propRow(layer, 'particles.seed', '随机种子'),
      this.propRow(layer, 'particles.lifetime', '寿命范围'),
      this.propRow(layer, 'particles.sizeOverLife', '大小 起/终'),
      this.propRow(layer, 'particles.colorOverLife', '颜色（起）'),
      this.propRow(layer, 'particles.colorOverLifeEnd', '颜色（终）'),
      this.propRow(layer, 'particles.opacityOverLife', '透明度 起/终'),
      this.simpleRow('叠加混合', el('input', { type: 'checkbox', checked: P.additive ? 'checked' : null, onchange: (e) => { this.store.mutate('叠加', () => P.additive = e.target.checked); this.app.invalidateCaches(); this.app.markDirty(); } }))));
    this.body.appendChild(this.section('碰撞', 'collision-' + layer.id,
      this.simpleRow('启用碰撞', el('input', { type: 'checkbox', checked: P.collision.enabled ? 'checked' : null, onchange: (e) => { this.store.mutate('碰撞', () => P.collision.enabled = e.target.checked); this.app.invalidateCaches(); this.app.refreshAll(); } })),
      ...targetRows,
      this.simpleRow('弹性', el('input', { type: 'number', step: '0.05', value: P.collision.restitution, style: { width: '70px' }, onchange: (e) => { this.store.mutate('弹性', () => P.collision.restitution = parseFloat(e.target.value) || 0); this.app.invalidateCaches(); } })),
      this.simpleRow('摩擦', el('input', { type: 'number', step: '0.05', value: P.collision.friction, style: { width: '70px' }, onchange: (e) => { this.store.mutate('摩擦', () => P.collision.friction = parseFloat(e.target.value) || 0); this.app.invalidateCaches(); } })),
      this.simpleRow('次级发射数', el('input', { type: 'number', value: P.collision.secondary, style: { width: '70px' }, onchange: (e) => { this.store.mutate('次级', () => P.collision.secondary = parseInt(e.target.value) || 0); this.app.invalidateCaches(); } })),
      this.simpleRow('次级概率', el('input', { type: 'number', step: '0.05', value: P.collision.secondaryChance, style: { width: '70px' }, onchange: (e) => { this.store.mutate('次级概率', () => P.collision.secondaryChance = parseFloat(e.target.value) || 0); this.app.invalidateCaches(); } }))));
    this.body.appendChild(this.section('拖尾', 'trails-' + layer.id,
      this.simpleRow('启用拖尾', el('input', { type: 'checkbox', checked: P.trails.enabled ? 'checked' : null, onchange: (e) => { this.store.mutate('拖尾', () => P.trails.enabled = e.target.checked); this.app.invalidateCaches(); this.app.refreshAll(); } })),
      this.simpleRow('长度', el('input', { type: 'number', value: P.trails.length, style: { width: '70px' }, onchange: (e) => { this.store.mutate('拖尾长度', () => P.trails.length = parseInt(e.target.value) || 0); this.app.invalidateCaches(); } })),
      this.simpleRow('宽度', el('input', { type: 'number', step: '0.5', value: P.trails.width, style: { width: '70px' }, onchange: (e) => { this.store.mutate('拖尾宽度', () => P.trails.width = parseFloat(e.target.value) || 0); this.app.invalidateCaches(); } })),
      this.simpleRow('颜色', el('input', { type: 'color', value: P.trails.color, onchange: (e) => { this.store.mutate('拖尾颜色', () => P.trails.color = e.target.value); this.app.invalidateCaches(); this.app.markDirty(); } }))));
    this.body.appendChild(this.section('力场', 'pfields-' + layer.id, ...fieldRows,
      el('div', { class: 'hint-text' }, '勾选的空间场实际改变粒子运动，可与重力组合。')));
  }

  buildMasksSection(layer) {
    const maskEls = (layer.masks || []).map((m, mi) => {
      const base = `masks.${mi}`;
      return el('div', { style: { border: '1px solid #3a3f4d', borderRadius: '4px', padding: '6px', marginBottom: '6px' } },
        el('div', { style: { display: 'flex', gap: '4px', alignItems: 'center', marginBottom: '4px' } },
          el('span', { style: { flex: '1', fontWeight: 'bold' } }, m.name),
          el('button', { style: { padding: '0 6px', fontSize: '10px' }, title: '显示/隐藏', onclick: () => { this.store.mutate('蒙版显示', () => m.visible = !m.visible); this.app.invalidateCaches(); this.app.refreshAll(); } }, m.visible ? '◉' : '○'),
          el('button', { style: { padding: '0 6px', fontSize: '10px' }, onclick: () => { this.store.mutate('删除蒙版', () => layer.masks.splice(mi, 1)); this.app.invalidateCaches(); this.app.refreshAll(); } }, '✕')),
        this.propRow(layer, base + '.path', '路径'),
        this.simpleRow('反转', el('input', { type: 'checkbox', checked: m.inverted ? 'checked' : null, onchange: (e) => { this.store.mutate('蒙版反转', () => m.inverted = e.target.checked); this.app.invalidateCaches(); this.app.markDirty(); } })),
        this.propRow(layer, base + '.feather', '羽化'),
        this.propRow(layer, base + '.opacity', '不透明度'),
        this.simpleRow('模式', (() => {
          const sel = el('select', {});
          for (const [v, label] of [['add', '加'], ['subtract', '减']]) {
            const o = el('option', { value: v }, label);
            if (v === m.mode) o.selected = true;
            sel.appendChild(o);
          }
          sel.addEventListener('change', () => { this.store.mutate('蒙版模式', () => m.mode = sel.value); this.app.invalidateCaches(); this.app.markDirty(); });
          return sel;
        })()),
        el('div', { class: 'hint-text' }, '选中图层后，蒙版路径控制点显示在画布上，可直接拖动编辑。'));
    });
    const addBtns = el('div', { style: { display: 'flex', gap: '4px', flexWrap: 'wrap' } },
      el('button', { onclick: () => this.addMask('rect') }, '＋矩形蒙版'),
      el('button', { onclick: () => this.addMask('ellipse') }, '＋椭圆蒙版'),
      el('button', { onclick: () => this.addMask('free') }, '＋自由路径'));
    // 轨道遮罩
    const matteSel = el('select', {});
    matteSel.appendChild(el('option', { value: '' }, '（无）'));
    const idx = this.comp.layers.indexOf(layer);
    for (let i = 0; i < idx; i++) {
      const l = this.comp.layers[i];
      const o = el('option', { value: l.id }, l.name + '（上方图层）');
      if (layer.trackMatte && layer.trackMatte.layerId === l.id) o.selected = true;
      matteSel.appendChild(o);
    }
    matteSel.addEventListener('change', () => {
      this.store.mutate('轨道遮罩', () => {
        if (!matteSel.value) layer.trackMatte = null;
        else layer.trackMatte = { layerId: matteSel.value, mode: (layer.trackMatte && layer.trackMatte.mode) || 'alpha' };
      });
      this.app.invalidateCaches(); this.app.refreshAll();
    });
    const matteModeSel = el('select', {});
    for (const [v, label] of [['alpha', 'Alpha 蒙版'], ['alphaInv', 'Alpha 反转'], ['luma', '亮度蒙版'], ['lumaInv', '亮度反转']]) {
      const o = el('option', { value: v }, label);
      if (layer.trackMatte && layer.trackMatte.mode === v) o.selected = true;
      matteModeSel.appendChild(o);
    }
    matteModeSel.addEventListener('change', () => {
      this.store.mutate('遮罩模式', () => { if (layer.trackMatte) layer.trackMatte.mode = matteModeSel.value; });
      this.app.invalidateCaches(); this.app.refreshAll();
    });
    this.body.appendChild(this.section('蒙版（' + (layer.masks || []).length + '）', 'masks-' + layer.id,
      ...maskEls, addBtns,
      el('div', { style: { marginTop: '6px' } },
        this.simpleRow('轨道遮罩', matteSel),
        this.simpleRow('遮罩模式', matteModeSel))));
  }

  addMask(kind) {
    const layer = this.app.selectedLayer();
    if (!layer) return;
    const comp = this.comp;
    this.store.mutate('添加蒙版', () => {
      const m = createMask('蒙版 ' + ((layer.masks || []).length + 1));
      const cx = comp.width / 2, cy = comp.height / 2;
      if (kind === 'rect') m.path.value = rectPath(cx - 200, cy - 150, 400, 300);
      else if (kind === 'ellipse') m.path.value = ellipsePath(cx, cy, 220, 160);
      else m.path.value = { contours: [{ closed: true, pts: [
        { x: cx - 200, y: cy - 100, in: null, out: { x: 60, y: -40 } },
        { x: cx + 200, y: cy - 120, in: { x: -60, y: -30 }, out: null },
        { x: cx + 180, y: cy + 130, in: null, out: { x: -50, y: 40 } },
        { x: cx - 180, y: cy + 110, in: { x: 50, y: 30 }, out: null },
      ] }] };
      layer.masks = layer.masks || [];
      layer.masks.push(m);
    });
    this.app.invalidateCaches();
    this.app.refreshAll();
  }

  buildEffectsSection(layer) {
    const fxEls = (layer.effects || []).map((fx, fi) => {
      const base = `effects.${fi}`;
      const paramRows = Object.keys(fx.params).map(k => this.propRow(layer, `${base}.params.${k}`, fx.params[k].name || k));
      return el('div', { style: { border: '1px solid #3a3f4d', borderRadius: '4px', padding: '6px', marginBottom: '6px' } },
        el('div', { style: { display: 'flex', gap: '4px', alignItems: 'center', marginBottom: '4px' } },
          el('span', { style: { flex: '1', fontWeight: 'bold' } }, fx.name),
          el('button', { style: { padding: '0 6px', fontSize: '10px' }, title: '上移', onclick: () => {
            if (fi === 0) return;
            this.store.mutate('效果排序', () => { const arr = layer.effects; [arr[fi - 1], arr[fi]] = [arr[fi], arr[fi - 1]]; });
            this.app.invalidateCaches(); this.app.refreshAll();
          } }, '↑'),
          el('button', { style: { padding: '0 6px', fontSize: '10px' }, title: '下移', onclick: () => {
            if (fi >= layer.effects.length - 1) return;
            this.store.mutate('效果排序', () => { const arr = layer.effects; [arr[fi + 1], arr[fi]] = [arr[fi], arr[fi + 1]]; });
            this.app.invalidateCaches(); this.app.refreshAll();
          } }, '↓'),
          el('button', { style: { padding: '0 6px', fontSize: '10px' }, title: '显示/隐藏', onclick: () => { this.store.mutate('效果显示', () => fx.visible = !fx.visible); this.app.invalidateCaches(); this.app.refreshAll(); } }, fx.visible ? '◉' : '○'),
          el('button', { style: { padding: '0 6px', fontSize: '10px' }, onclick: () => { this.store.mutate('删除效果', () => layer.effects.splice(fi, 1)); this.app.invalidateCaches(); this.app.refreshAll(); } }, '✕')),
        ...paramRows);
    });
    const addSel = el('select', { style: { width: '100%' } },
      el('option', { value: '' }, '＋ 添加效果…'),
      ...Object.entries(EFFECT_TYPES).map(([k, def]) => el('option', { value: k }, def.label)));
    addSel.addEventListener('change', () => {
      if (!addSel.value) return;
      this.store.mutate('添加效果', () => layer.effects.push(createEffect(addSel.value)));
      this.app.invalidateCaches(); this.app.refreshAll();
    });
    this.body.appendChild(this.section('效果（' + (layer.effects || []).length + '）', 'effects-' + layer.id,
      ...fxEls, addSel,
      el('div', { class: 'hint-text' }, '效果按列表顺序应用，参数均可打关键帧或加表达式。发光与投影可超出图层原有边界。')));
  }
}
