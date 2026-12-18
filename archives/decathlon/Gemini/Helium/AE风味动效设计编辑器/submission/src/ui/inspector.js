// Context-Sensitive Property Inspector for ALL 11 layer types
// Every animatable property has: Stopwatch (toggle keyframe animation), live value edit (creates/updates kf at current time!),
// and Expression toggle (fx=) with live error/cycle banner and AE snippet chips!

import {
  LAYER_TYPE_LABELS,
  LAYER_TYPE_COLORS,
  BLEND_MODES,
  TRACK_MATTE_TYPES,
  resolvePropByPath,
  prop,
} from '../model/schema.js';
import { makeEffect, makeMask, makeShapeOperator, makeTextAnimator, makeRectContour, makeEllipseContour, makePolygonContour } from '../model/defaults.js';
import { evalProp, expressionErrors, reparentLayerPreserveWorld } from '../anim/eval.js';
import { setPropValueAtTime } from '../anim/keyframes.js';
import { BUNDLED_FONTS } from '../geom/font.js';
import { INSTRUMENT_OPTIONS } from '../audio/synth.js';
import { invalidateNodeCache } from '../geom/nodes.js';
import { invalidateParticleCache } from '../sim/particles.js';
import { createId } from '../core/id.js';
import { escapeHtml } from './projectPanel.js';

const EXPR_SNIPPETS = [
  ['wiggle', 'wiggle(2, 20)'],
  ['loopCycle', 'loopOut("cycle")'],
  ['loopPing', 'loopOut("pingpong")'],
  ['linear', 'linear(time, 0, 5, 0, 100)'],
  ['ease', 'ease(time, 0, 5, 0, 100)'],
  ['valueAtTime', 'valueAtTime(time - 0.3)'],
  ['layerRef', 'thisComp.layer("空对象 1").transform.rotation'],
];

export class InspectorController {
  constructor(app) {
    this.app = app;
    this.titleEl = document.getElementById('inspector-title');
    this.badgeEl = document.getElementById('inspector-type-badge');
    this.body = document.getElementById('inspector-body');
    this._openExprPaths = new Set();
    this._liveRefs = []; // fast in-place value updaters during scrubbing/playback
  }

  _mkGroup(title, extraEl = null) {
    const g = document.createElement('div');
    g.className = 'ins-group';
    const h = document.createElement('div');
    h.className = 'ins-group-head';
    h.innerHTML = `<span>${escapeHtml(title)}</span>`;
    if (extraEl) h.appendChild(extraEl);
    const b = document.createElement('div');
    b.className = 'ins-group-body';
    g.append(h, b);
    return { el: g, body: b };
  }

  _mkAnimPropRow(comp, layer, label, propPath, opts = {}) {
    const propObj = resolvePropByPath(layer, propPath);
    if (!propObj) return null;
    const time = this.app.currentTime;
    const wrap = document.createElement('div');

    const row = document.createElement('div');
    row.className = 'prop-row';

    // Stopwatch keyframe toggle
    const kfBtn = document.createElement('button');
    const isAtKf = propObj.animated && propObj.keyframes.some((k) => Math.abs(k.time - time) < 0.02);
    kfBtn.className = `kf-btn${propObj.animated ? ' animated' : ''}${isAtKf ? ' at-kf' : ''}`;
    kfBtn.textContent = '◆';
    kfBtn.title = propObj.animated ? '点击关闭关键帧动画（或保留值）' : '开启关键帧动画并在当前时刻创建关键帧';
    kfBtn.onclick = () => {
      this.app.history.pushBefore(this.app.project, `${label} 关键帧`);
      if (!propObj.animated) {
        propObj.animated = true;
        const v = evalProp(comp, layer, propPath, propObj, time);
        setPropValueAtTime(propObj, time, v);
      } else {
        const existingIdx = propObj.keyframes.findIndex((k) => Math.abs(k.time - time) < 0.02);
        if (existingIdx >= 0 && propObj.keyframes.length > 1) {
          propObj.keyframes.splice(existingIdx, 1);
        } else {
          const v = evalProp(comp, layer, propPath, propObj, time);
          setPropValueAtTime(propObj, time, v);
        }
      }
      this.app.refreshTimeline();
      this.render();
      this.app.renderNow(false);
    };

    const lbl = document.createElement('span');
    lbl.className = 'prop-lbl';
    lbl.textContent = label;
    lbl.title = propPath;

    const ctrls = document.createElement('div');
    ctrls.className = 'prop-controls';

    const val = evalProp(comp, layer, propPath, propObj, time);
    const applyVal = (nextVal, commit = true) => {
      if (commit) this.app.history.pushBefore(this.app.project, `修改 ${label}`);
      setPropValueAtTime(propObj, this.app.currentTime, nextVal);
      if (layer.type === 'solid3d' || layer.type === 'particle' || layer.type === 'field') {
        this.app.compositor.invalidateAllCaches();
        invalidateParticleCache();
      }
      this.app.renderNow(false);
      if (commit) {
        this.app.refreshTimeline();
        this.app.refreshCurveEditor();
      }
    };

    let inputs = [];
    if (typeof val === 'number') {
      const inp = document.createElement('input');
      inp.type = 'number';
      inp.className = 'num-inp';
      inp.step = opts.step ?? (Math.abs(val) < 2 ? '0.02' : '1');
      if (opts.min !== undefined) inp.min = opts.min;
      if (opts.max !== undefined) inp.max = opts.max;
      inp.value = formatNum(val);
      inp.onchange = () => {
        const n = parseFloat(inp.value);
        if (Number.isFinite(n)) applyVal(n, true);
      };
      ctrls.appendChild(inp);
      inputs = [inp];
    } else if (Array.isArray(val) && typeof val[0] === 'number') {
      const count = opts.dims ?? Math.min(3, val.length);
      for (let i = 0; i < count; i++) {
        const inp = document.createElement('input');
        inp.type = 'number';
        inp.className = 'num-inp';
        inp.step = opts.step ?? '1';
        inp.value = formatNum(val[i] ?? 0);
        inp.title = ['X', 'Y', 'Z'][i] || '';
        inp.onchange = () => {
          const cur = evalProp(comp, layer, propPath, propObj, this.app.currentTime);
          const next = (Array.isArray(cur) ? cur.slice() : [0, 0, 0]);
          const n = parseFloat(inp.value);
          if (Number.isFinite(n)) {
            next[i] = n;
            applyVal(next, true);
          }
        };
        ctrls.appendChild(inp);
        inputs.push(inp);
      }
    } else if (typeof val === 'string' && val.startsWith('#')) {
      const inp = document.createElement('input');
      inp.type = 'color';
      inp.className = 'col-inp';
      inp.value = val;
      inp.oninput = () => applyVal(inp.value, false);
      inp.onchange = () => applyVal(inp.value, true);
      const hexSpan = document.createElement('span');
      hexSpan.style.cssText = 'font-family:var(--font-mono);font-size:10px;color:var(--text-2)';
      hexSpan.textContent = val;
      ctrls.append(inp, hexSpan);
      inputs = [inp, hexSpan];
    }

    // Track for fast live playback sync
    this._liveRefs.push({ comp, layer, propPath, propObj, inputs, kfBtn });

    // Expression toggle button
    const errKey = `${layer.id}:${propPath}`;
    const errMsg = expressionErrors.get(errKey);
    const fxBtn = document.createElement('button');
    fxBtn.className = `fx-btn${propObj.expression?.enabled ? ' active' : ''}${errMsg ? ' has-err' : ''}`;
    fxBtn.textContent = 'fx';
    fxBtn.title = errMsg ? `表达式错误：${errMsg}` : '打开/编辑表达式';
    const openKey = `${layer.id}:${propPath}`;
    fxBtn.onclick = () => {
      if (this._openExprPaths.has(openKey)) this._openExprPaths.delete(openKey);
      else this._openExprPaths.add(openKey);
      this.render();
    };

    row.append(kfBtn, lbl, ctrls, fxBtn);
    wrap.appendChild(row);

    // Inline Expression Editor box
    if (this._openExprPaths.has(openKey) || (propObj.expression?.enabled && errMsg)) {
      const box = document.createElement('div');
      box.className = 'expr-box';
      const head = document.createElement('div');
      head.style.cssText = 'display:flex;align-items:center;justify-content:space-between;font-size:10px;color:#c4b5fd';
      const chkLbl = document.createElement('label');
      const chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.checked = !!propObj.expression?.enabled;
      chk.onchange = () => {
        this.app.history.pushBefore(this.app.project, `切换表达式 ${label}`);
        propObj.expression.enabled = chk.checked;
        if (chk.checked && !propObj.expression.code) propObj.expression.code = 'value';
        this.app.renderNow(false);
        this.render();
        this.app.refreshCurveEditor();
      };
      chkLbl.append(chk, document.createTextNode(' 启用表达式'));
      const jumpCurve = document.createElement('button');
      jumpCurve.className = 'chip-btn';
      jumpCurve.textContent = '查看曲线';
      jumpCurve.onclick = () => {
        this.app.curveEditor.selectProperty(layer.id, propPath);
        this.app.setBottomTab('curves');
      };
      head.append(chkLbl, jumpCurve);

      const ta = document.createElement('textarea');
      ta.className = 'expr-textarea';
      ta.placeholder = '例如: wiggle(3, 25) 或 thisComp.layer("空对象").transform.rotation';
      ta.value = propObj.expression?.code || '';
      ta.onchange = () => {
        this.app.history.pushBefore(this.app.project, `编辑表达式 ${label}`);
        propObj.expression.code = ta.value;
        propObj.expression.enabled = !!ta.value.trim();
        this.app.renderNow(false);
        this.render();
        this.app.refreshCurveEditor();
      };

      const chips = document.createElement('div');
      chips.className = 'expr-chips';
      for (const [name, code] of EXPR_SNIPPETS) {
        const cb = document.createElement('button');
        cb.className = 'chip-btn';
        cb.textContent = name;
        cb.onclick = () => {
          ta.value = code;
          propObj.expression.code = code;
          propObj.expression.enabled = true;
          this.app.history.pushBefore(this.app.project, `应用表达式 ${name}`);
          this.app.renderNow(false);
          this.render();
          this.app.refreshCurveEditor();
        };
        chips.appendChild(cb);
      }

      box.append(head, ta, chips);
      if (errMsg) {
        const eEl = document.createElement('div');
        eEl.className = 'expr-error';
        eEl.textContent = `错误（已退回关键帧值）：${errMsg}`;
        box.appendChild(eEl);
      }
      wrap.appendChild(box);
    }

    return wrap;
  }

  syncLiveValues() {
    const t = this.app.currentTime;
    for (const ref of this._liveRefs) {
      if (document.activeElement && ref.inputs.includes(document.activeElement)) continue;
      const val = evalProp(ref.comp, ref.layer, ref.propPath, ref.propObj, t);
      if (typeof val === 'number' && ref.inputs[0]) {
        ref.inputs[0].value = formatNum(val);
      } else if (Array.isArray(val)) {
        ref.inputs.forEach((inp, i) => {
          if (inp && typeof val[i] === 'number') inp.value = formatNum(val[i]);
        });
      } else if (typeof val === 'string' && val.startsWith('#')) {
        if (ref.inputs[0]) ref.inputs[0].value = val;
        if (ref.inputs[1]) ref.inputs[1].textContent = val;
      }
      const isAtKf = ref.propObj.animated && ref.propObj.keyframes.some((k) => Math.abs(k.time - t) < 0.02);
      ref.kfBtn.classList.toggle('at-kf', isAtKf);
    }
  }

  render() {
    const comp = this.app.getActiveComp();
    this._liveRefs = [];
    this.body.innerHTML = '';
    if (!comp) return;

    const sel = comp.layers.filter((l) => this.app.selectedLayerIds.has(l.id));
    if (sel.length === 0) {
      this.titleEl.textContent = '属性检查器';
      this.badgeEl.hidden = true;
      this.body.innerHTML = `<div class="empty-ins">未选择图层。<br>请在画布或时间轴点击一个图层进行编辑。</div>`;
      return;
    }

    if (sel.length > 1) {
      this.titleEl.textContent = `已选 ${sel.length} 个图层`;
      this.badgeEl.hidden = false;
      this.badgeEl.textContent = '多选';
      const g = this._mkGroup('批量操作');
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;gap:4px;flex-wrap:wrap';
      const mkB = (lbl, fn) => {
        const b = document.createElement('button');
        b.className = 'mini-btn'; b.textContent = lbl; b.onclick = fn; return b;
      };
      row.append(
        mkB('原位预合成 (Ctrl+Shift+C)', () => this.app.precomposeSelected()),
        mkB('复制选中', () => this.app.duplicateSelectedLayers()),
        mkB('删除选中', () => this.app.deleteSelectedLayers())
      );
      g.body.appendChild(row);
      this.body.appendChild(g.el);
      return;
    }

    const layer = sel[0];
    this.titleEl.textContent = layer.name;
    this.badgeEl.hidden = false;
    this.badgeEl.textContent = LAYER_TYPE_LABELS[layer.type] || layer.type;
    this.badgeEl.style.background = `${LAYER_TYPE_COLORS[layer.type] || '#475569'}44`;
    this.badgeEl.style.border = `1px solid ${LAYER_TYPE_COLORS[layer.type] || '#64748b'}`;

    // ---- 1. General Layer Meta, Parenting, Blend & Track Matte ----
    const actRow = document.createElement('div');
    actRow.style.cssText = 'display:flex;gap:3px';
    const bDup = document.createElement('button'); bDup.className = 'mini-btn'; bDup.textContent = '复制'; bDup.onclick = () => this.app.duplicateSelectedLayers();
    const bDel = document.createElement('button'); bDel.className = 'mini-btn danger'; bDel.textContent = '删除'; bDel.onclick = () => this.app.deleteSelectedLayers();
    actRow.append(bDup, bDel);

    const metaG = this._mkGroup('图层属性', actRow);
    // Parent selector (preserves visual world transform!)
    const pSel = document.createElement('select'); pSel.className = 'sel-inp';
    const noneO = document.createElement('option'); noneO.value = ''; noneO.textContent = '（无父级）'; pSel.appendChild(noneO);
    for (const other of comp.layers) {
      if (other.id === layer.id) continue;
      const o = document.createElement('option'); o.value = other.id; o.textContent = other.name;
      if (layer.parentId === other.id) o.selected = true;
      pSel.appendChild(o);
    }
    pSel.onchange = () => {
      this.app.history.pushBefore(this.app.project, '更改父级');
      reparentLayerPreserveWorld(comp, layer, pSel.value || null, this.app.currentTime);
      this.render();
      this.app.renderNow(false);
    };
    metaG.body.appendChild(mkSimpleRow('父级关联', pSel));

    // Blend mode
    const bmSel = document.createElement('select'); bmSel.className = 'sel-inp';
    for (const m of BLEND_MODES) {
      const o = document.createElement('option'); o.value = m.id; o.textContent = m.label;
      if ((layer.blendMode || 'normal') === m.id) o.selected = true;
      bmSel.appendChild(o);
    }
    bmSel.onchange = () => {
      this.app.history.pushBefore(this.app.project, '更改混合模式');
      layer.blendMode = bmSel.value;
      this.app.renderNow(false);
    };
    metaG.body.appendChild(mkSimpleRow('混合模式', bmSel));

    // Track Matte
    const tmType = document.createElement('select'); tmType.className = 'sel-inp';
    for (const m of TRACK_MATTE_TYPES) {
      const o = document.createElement('option'); o.value = m.id; o.textContent = m.label;
      if ((layer.trackMatte?.type || 'none') === m.id) o.selected = true;
      tmType.appendChild(o);
    }
    const tmLayer = document.createElement('select'); tmLayer.className = 'sel-inp';
    const tmNone = document.createElement('option'); tmNone.value = ''; tmNone.textContent = '选择遮罩层'; tmLayer.appendChild(tmNone);
    for (const other of comp.layers) {
      if (other.id === layer.id) continue;
      const o = document.createElement('option'); o.value = other.id; o.textContent = other.name;
      if (layer.trackMatte?.layerId === other.id) o.selected = true;
      tmLayer.appendChild(o);
    }
    const applyTM = () => {
      this.app.history.pushBefore(this.app.project, '设置轨道遮罩');
      layer.trackMatte = { type: tmType.value, layerId: tmLayer.value || null };
      this.app.renderNow(false);
    };
    tmType.onchange = applyTM;
    tmLayer.onchange = applyTM;
    metaG.body.appendChild(mkSimpleRow('轨道遮罩', tmType));
    if (layer.trackMatte?.type && layer.trackMatte.type !== 'none') {
      metaG.body.appendChild(mkSimpleRow('遮罩源层', tmLayer));
    }
    this.body.appendChild(metaG.el);

    // ---- 2. Transform ----
    const trG = this._mkGroup('变换');
    const dims = layer.is3D ? 3 : 2;
    [
      ['锚点', 'transform.anchor', { dims }],
      ['位置', 'transform.position', { dims }],
      ['缩放 %', 'transform.scale', { dims }],
      ...(layer.is3D ? [['X 旋转', 'transform.rotationX'], ['Y 旋转', 'transform.rotationY']] : []),
      [layer.is3D ? 'Z 旋转' : '旋转', 'transform.rotationZ'],
      ['不透明度 %', 'transform.opacity', { min: 0, max: 100 }],
    ].forEach(([lbl, p, o]) => {
      const r = this._mkAnimPropRow(comp, layer, lbl, p, o);
      if (r) trG.body.appendChild(r);
    });
    // Spatial motion-path controls for animated Position keyframe at/near current time!
    if (layer.transform?.position?.animated && layer.transform.position.keyframes.length >= 2) {
      const kfs = layer.transform.position.keyframes;
      let nearest = kfs[0];
      let bestD = Infinity;
      for (const k of kfs) {
        const d = Math.abs(k.time - this.app.currentTime);
        if (d < bestD) { bestD = d; nearest = k; }
      }
      const spRow = document.createElement('div');
      spRow.className = 'prop-row';
      const sl = document.createElement('span'); sl.className = 'prop-lbl'; sl.textContent = '空间路径';
      const sc = document.createElement('div'); sc.className = 'prop-controls'; sc.style.gap = '2px';
      const mkSp = (lbl, type, broken = null) => {
        const b = document.createElement('button');
        b.className = 'mini-btn';
        b.style.height = '19px';
        b.style.fontSize = '9.5px';
        b.style.padding = '0 4px';
        const active = broken !== null ? !!nearest.spatialBroken : nearest.spatialType === type;
        if (active) { b.style.borderColor = 'var(--cyan)'; b.style.color = '#7dd3fc'; }
        b.textContent = lbl;
        b.onclick = () => {
          this.app.history.pushBefore(this.app.project, '设置空间路径类型');
          if (broken !== null) {
            nearest.spatialBroken = !nearest.spatialBroken;
          } else {
            nearest.spatialType = type;
            if (type === 'linear') {
              nearest.spatialIn = [0, 0, 0]; nearest.spatialOut = [0, 0, 0];
            } else if (type === 'bezier' || type === 'corner') {
              const sorted = kfs.slice().sort((a, bb) => a.time - bb.time);
              const idx = sorted.indexOf(nearest);
              const prev = sorted[idx - 1];
              const next = sorted[idx + 1];
              if (Math.hypot(...(nearest.spatialOut || [0, 0, 0])) < 1 && next) {
                nearest.spatialOut = [
                  (next.value[0] - nearest.value[0]) * 0.25,
                  (next.value[1] - nearest.value[1]) * 0.25 + 60,
                  ((next.value[2] || 0) - (nearest.value[2] || 0)) * 0.25,
                ];
              }
              if (Math.hypot(...(nearest.spatialIn || [0, 0, 0])) < 1 && prev) {
                nearest.spatialIn = [
                  (prev.value[0] - nearest.value[0]) * 0.25,
                  (prev.value[1] - nearest.value[1]) * 0.25 + 60,
                  ((prev.value[2] || 0) - (nearest.value[2] || 0)) * 0.25,
                ];
              }
              nearest.spatialBroken = type === 'corner';
            }
          }
          this.render();
          this.app.renderNow(false);
        };
        return b;
      };
      sc.append(mkSp('直线', 'linear'), mkSp('曲线', 'bezier'), mkSp('尖角', 'corner'), mkSp('断柄', null, true));
      spRow.append(sl, sc);
      trG.body.appendChild(spRow);
    }
    this.body.appendChild(trG.el);

    // ---- 3. Layer-Type-Specific Panels ----
    if (layer.type === 'text') this._buildTextPanel(comp, layer);
    if (layer.type === 'shape') this._buildShapePanel(comp, layer);
    if (layer.type === 'solid3d') this._buildSolid3DPanel(comp, layer);
    if (layer.type === 'camera') this._buildCameraPanel(comp, layer);
    if (layer.type === 'light') this._buildLightPanel(comp, layer);
    if (layer.type === 'field') this._buildFieldPanel(comp, layer);
    if (layer.type === 'particle') this._buildParticlePanel(comp, layer);
    if (layer.type === 'precomp') this._buildPrecompPanel(comp, layer);
    if (layer.type === 'audio') this._buildAudioPanel(comp, layer);

    // ---- 4. Masks ----
    if (layer.type !== 'camera' && layer.type !== 'light' && layer.type !== 'audio') {
      this._buildMasksPanel(comp, layer);
    }

    // ---- 5. Effects Stack (ordered!) ----
    if (layer.type !== 'camera' && layer.type !== 'light' && layer.type !== 'audio' && layer.type !== 'null' && layer.type !== 'field') {
      this._buildEffectsPanel(comp, layer);
    }
  }

  _buildTextPanel(comp, layer) {
    const td = layer.textData;
    const convBtn = document.createElement('button');
    convBtn.className = 'mini-btn';
    convBtn.textContent = '转为三维字块';
    convBtn.onclick = () => this.app.convertTextTo3DSolid(layer);
    const g = this._mkGroup('文字内容与排版', convBtn);

    const ta = document.createElement('textarea');
    ta.className = 'expr-textarea';
    ta.style.fontFamily = 'inherit';
    ta.value = td.text || '';
    ta.onchange = () => {
      this.app.history.pushBefore(this.app.project, '修改文字');
      td.text = ta.value;
      invalidateNodeCache();
      this.app.compositor.invalidateAllCaches();
      this.app.renderNow(false);
    };
    g.body.appendChild(ta);

    const fSel = document.createElement('select'); fSel.className = 'sel-inp';
    for (const f of BUNDLED_FONTS) {
      const o = document.createElement('option'); o.value = f.id; o.textContent = f.name;
      if (td.fontId === f.id) o.selected = true;
      fSel.appendChild(o);
    }
    fSel.onchange = () => {
      this.app.history.pushBefore(this.app.project, '切换字体');
      td.fontId = fSel.value;
      this.app.compositor.invalidateAllCaches();
      this.app.renderNow(false);
    };
    g.body.appendChild(mkSimpleRow('字体', fSel));

    const aSel = document.createElement('select'); aSel.className = 'sel-inp';
    [['left', '左对齐'], ['center', '居中'], ['right', '右对齐']].forEach(([v, l]) => {
      const o = document.createElement('option'); o.value = v; o.textContent = l;
      if ((td.align || 'center') === v) o.selected = true;
      aSel.appendChild(o);
    });
    aSel.onchange = () => { this.app.history.pushBefore(this.app.project, '更改文字对齐'); td.align = aSel.value; this.app.compositor.invalidateAllCaches(); this.app.renderNow(false); };
    g.body.appendChild(mkSimpleRow('对齐', aSel));

    ['fontSize', 'lineHeight', 'tracking', 'fillColor'].forEach((k) => {
      const labels = { fontSize: '字号', lineHeight: '行距', tracking: '字距', fillColor: '填充颜色' };
      const r = this._mkAnimPropRow(comp, layer, labels[k], `textData.${k}`);
      if (r) g.body.appendChild(r);
    });
    const tsChk = document.createElement('input'); tsChk.type = 'checkbox'; tsChk.checked = !!td.strokeEnabled;
    tsChk.onchange = () => { this.app.history.pushBefore(this.app.project, '切换文字描边'); td.strokeEnabled = tsChk.checked; this.render(); this.app.renderNow(false); };
    g.body.appendChild(mkSimpleRow('启用描边', tsChk));
    if (td.strokeEnabled) {
      const tsc = this._mkAnimPropRow(comp, layer, '描边色', 'textData.strokeColor'); if (tsc) g.body.appendChild(tsc);
      const tsw = this._mkAnimPropRow(comp, layer, '描边宽', 'textData.strokeWidth'); if (tsw) g.body.appendChild(tsw);
    }

    // Text Animators
    const addAnim = document.createElement('button');
    addAnim.className = 'mini-btn';
    addAnim.textContent = '+ 动画器';
    addAnim.onclick = () => {
      this.app.history.pushBefore(this.app.project, '添加文字动画器');
      td.animators.push(makeTextAnimator());
      this.render();
      this.app.renderNow(false);
    };
    const ag = this._mkGroup('文字动画器', addAnim);
    (td.animators || []).forEach((an, idx) => {
      const card = document.createElement('div');
      card.className = 'sub-card';
      const head = document.createElement('div'); head.className = 'sub-card-head';
      const bSel = document.createElement('select'); bSel.className = 'sel-inp'; bSel.style.width = '76px';
      [['char', '按字'], ['word', '按词'], ['line', '按行']].forEach(([v, l]) => {
        const o = document.createElement('option'); o.value = v; o.textContent = l;
        if (an.basedOn === v) o.selected = true;
        bSel.appendChild(o);
      });
      bSel.onchange = () => { this.app.history.pushBefore(this.app.project, '切换文字动画范围'); an.basedOn = bSel.value; this.app.renderNow(false); };
      const del = document.createElement('button'); del.className = 'mini-btn danger'; del.textContent = '删';
      del.onclick = () => { this.app.history.pushBefore(this.app.project, '删除文字动画器'); td.animators.splice(idx, 1); this.render(); this.app.renderNow(false); };
      head.append(document.createTextNode(an.name), bSel, del);
      card.appendChild(head);
      [['起点%', 'start'], ['终点%', 'end'], ['偏移', 'offset'], ['软边%', 'softness'], ['位置', 'position', { dims: 2 }], ['缩放', 'scale', { dims: 2 }], ['旋转', 'rotation'], ['透明%', 'opacity']].forEach(([lbl, k, o]) => {
        const rr = this._mkAnimPropRow(comp, layer, lbl, `textData.animators.${idx}.${k}`, o);
        if (rr) card.appendChild(rr);
      });
      ag.body.appendChild(card);
    });
    this.body.append(g.el, ag.el);
  }

  _buildShapePanel(comp, layer) {
    const sd = layer.shapeData;
    const g = this._mkGroup('形状填充与描边');
    if (sd.linkTextNodeId) {
      const note = document.createElement('div');
      note.style.cssText = 'font-size:10px;color:var(--cyan);padding:2px 0';
      note.textContent = `动态字形轮廓已链接至节点：${sd.linkTextNodeId}`;
      g.body.appendChild(note);
    }
    const fChk = document.createElement('input'); fChk.type = 'checkbox'; fChk.checked = !!sd.fill?.enabled;
    fChk.onchange = () => { this.app.history.pushBefore(this.app.project, '切换形状填充'); sd.fill.enabled = fChk.checked; this.app.renderNow(false); };
    g.body.appendChild(mkSimpleRow('启用填充', fChk));
    const fc = this._mkAnimPropRow(comp, layer, '填充色', 'shapeData.fill.color'); if (fc) g.body.appendChild(fc);
    const sChk = document.createElement('input'); sChk.type = 'checkbox'; sChk.checked = !!sd.stroke?.enabled;
    sChk.onchange = () => { this.app.history.pushBefore(this.app.project, '切换形状描边'); sd.stroke.enabled = sChk.checked; this.app.renderNow(false); };
    g.body.appendChild(mkSimpleRow('启用描边', sChk));
    const sc = this._mkAnimPropRow(comp, layer, '描边色', 'shapeData.stroke.color'); if (sc) g.body.appendChild(sc);
    const sw = this._mkAnimPropRow(comp, layer, '描边宽', 'shapeData.stroke.width'); if (sw) g.body.appendChild(sw);

    // Shape Items
    if (sd.items) {
      const addItem = document.createElement('select'); addItem.className = 'sel-inp'; addItem.style.width = '88px';
      addItem.innerHTML = '<option value="">+ 添加轮廓</option><option value="rect">矩形</option><option value="ellipse">椭圆</option><option value="polygon">六边形</option><option value="path">自由路径</option>';
      addItem.onchange = () => {
        const kind = addItem.value;
        if (!kind) return;
        this.app.history.pushBefore(this.app.project, '添加形状轮廓');
        const idx = sd.items.length + 1;
        const blankProp = (v) => ({ value: v, animated: false, keyframes: [], expression: { enabled: false, code: '' } });
        if (kind === 'path') {
          sd.items.push({ id: createId('sh'), name: `自由路径 ${idx}`, kind: 'path', enabled: true, contours: blankProp([makePolygonContour(5, 110, 0, 0)]) });
        } else {
          sd.items.push({
            id: createId('sh'),
            name: `${kind === 'rect' ? '矩形' : kind === 'ellipse' ? '椭圆' : '六边形'} ${idx}`,
            kind,
            enabled: true,
            sides: kind === 'polygon' ? 6 : undefined,
            width: blankProp(220),
            height: blankProp(220),
            cornerRadius: blankProp(0),
            pos: blankProp([idx > 1 ? 65 : 0, 0]),
            contours: blankProp([]),
          });
        }
        this.render(); this.app.renderNow(false);
      };
      const ig = this._mkGroup('轮廓元素', addItem);
      sd.items.forEach((it, idx) => {
        const card = document.createElement('div'); card.className = 'sub-card';
        const head = document.createElement('div'); head.className = 'sub-card-head';
        const del = document.createElement('button'); del.className = 'mini-btn danger'; del.textContent = '删';
        del.onclick = () => { this.app.history.pushBefore(this.app.project, '删除形状轮廓'); sd.items.splice(idx, 1); this.app.compositor.invalidateAllCaches(); this.render(); this.app.renderNow(false); };
        const kindLabel = { rect: '矩形', ellipse: '椭圆', polygon: '多边形', path: '路径' }[it.kind] || it.kind;
        head.append(document.createTextNode(`${idx}: ${it.name} (${kindLabel})`), del);
        card.appendChild(head);
        if (it.kind !== 'path') {
          const w = this._mkAnimPropRow(comp, layer, '宽', `shapeData.items.${idx}.width`); if (w) card.appendChild(w);
          const h = this._mkAnimPropRow(comp, layer, '高', `shapeData.items.${idx}.height`); if (h) card.appendChild(h);
          if (it.kind === 'rect') {
            const cr = this._mkAnimPropRow(comp, layer, '圆角', `shapeData.items.${idx}.cornerRadius`, { min: 0 }); if (cr) card.appendChild(cr);
          }
          const p = this._mkAnimPropRow(comp, layer, '偏移', `shapeData.items.${idx}.pos`, { dims: 2 }); if (p) card.appendChild(p);
        } else if (it.contours) {
          const pRow = document.createElement('div'); pRow.className = 'prop-row';
          const cBtn = document.createElement('button');
          const atKf = it.contours.animated && it.contours.keyframes.some((k) => Math.abs(k.time - this.app.currentTime) < 0.02);
          cBtn.className = `kf-btn${it.contours.animated ? ' animated' : ''}${atKf ? ' at-kf' : ''}`;
          cBtn.textContent = '◆';
          cBtn.title = it.contours.animated ? '在当前时间添加/移除轮廓路径关键帧' : '开启轮廓路径关键帧动画';
          cBtn.onclick = () => {
            this.app.history.pushBefore(this.app.project, '形状路径关键帧');
            if (!it.contours.animated) {
              it.contours.animated = true;
              setPropValueAtTime(it.contours, this.app.currentTime, structuredClone(evalProp(comp, layer, `shapeData.items.${idx}.contours`, it.contours, this.app.currentTime)));
            } else {
              const ei = it.contours.keyframes.findIndex((k) => Math.abs(k.time - this.app.currentTime) < 0.02);
              if (ei >= 0 && it.contours.keyframes.length > 1) it.contours.keyframes.splice(ei, 1);
              else setPropValueAtTime(it.contours, this.app.currentTime, structuredClone(evalProp(comp, layer, `shapeData.items.${idx}.contours`, it.contours, this.app.currentTime)));
            }
            this.app.refreshTimeline(); this.render(); this.app.renderNow(false);
          };
          const pLbl = document.createElement('span'); pLbl.className = 'prop-lbl'; pLbl.textContent = '路径动画';
          const eBtn = document.createElement('button'); eBtn.className = 'mini-btn'; eBtn.textContent = '钢笔编辑顶点/切线 (P)';
          eBtn.onclick = () => this.app.setTool('pen');
          const pc = document.createElement('div'); pc.className = 'prop-controls'; pc.appendChild(eBtn);
          pRow.append(cBtn, pLbl, pc);
          card.appendChild(pRow);
        }
        ig.body.appendChild(card);
      });
      this.body.appendChild(ig.el);
    }

    // Path Morphing (with hole correspondence!)
    if (!sd.morph) sd.morph = { enabled: false, progress: { value: 0, animated: false, keyframes: [], expression: { enabled: false, code: '' } }, targetContours: null };
    const morphG = this._mkGroup('路径形变 (含孔洞对应)');
    const mChk = document.createElement('input'); mChk.type = 'checkbox'; mChk.checked = !!sd.morph.enabled;
    mChk.onchange = () => {
      this.app.history.pushBefore(this.app.project, '切换路径形变');
      sd.morph.enabled = mChk.checked;
      if (mChk.checked && !sd.morph.targetContours) {
        sd.morph.targetContours = [makeEllipseContour(150, 150, 0, 0), { ...makeEllipseContour(75, 75, 0, 0), points: makeEllipseContour(75, 75, 0, 0).points.reverse() }];
      }
      this.app.compositor.invalidateAllCaches();
      this.render(); this.app.renderNow(false);
    };
    morphG.body.appendChild(mkSimpleRow('启用形变', mChk));
    if (sd.morph.enabled) {
      const mp = this._mkAnimPropRow(comp, layer, '形变进度%', 'shapeData.morph.progress', { min: 0, max: 100 });
      if (mp) morphG.body.appendChild(mp);
      const tSel = document.createElement('select'); tSel.className = 'sel-inp';
      [['ring', '带孔圆环'], ['frame', '带孔方框'], ['hex', '六边形'], ['rect', '圆角矩形']].forEach(([v, l]) => {
        const o = document.createElement('option'); o.value = v; o.textContent = l; tSel.appendChild(o);
      });
      tSel.onchange = () => {
        if (tSel.value === 'ring') {
          sd.morph.targetContours = [makeEllipseContour(150, 150, 0, 0), makeEllipseContour(72, 72, 0, 0)];
        } else if (tSel.value === 'frame') {
          sd.morph.targetContours = [makeRectContour(260, 220, 0, 0, 16), makeRectContour(120, 95, 0, 0, 8)];
        } else if (tSel.value === 'hex') {
          sd.morph.targetContours = [makePolygonContour(6, 145, 0, 0)];
        } else {
          sd.morph.targetContours = [makeRectContour(280, 180, 0, 0, 32)];
        }
        this.app.renderNow(false);
      };
      morphG.body.appendChild(mkSimpleRow('目标形状', tSel));
    }
    this.body.appendChild(morphG.el);

    // Ordered Operators (Trim / Repeater / Boolean)
    const addOp = document.createElement('select'); addOp.className = 'sel-inp'; addOp.style.width = '88px';
    addOp.innerHTML = '<option value="">+ 添加操作</option><option value="trim">修剪路径</option><option value="repeater">重复器</option><option value="boolean">布尔运算</option>';
    addOp.onchange = () => {
      if (!addOp.value) return;
      this.app.history.pushBefore(this.app.project, '添加形状操作');
      sd.operators.push(makeShapeOperator(addOp.value));
      this.render(); this.app.renderNow(false);
    };
    const og = this._mkGroup('形状操作栈 (可调序)', addOp);
    (sd.operators || []).forEach((op, idx) => {
      const card = document.createElement('div'); card.className = 'sub-card';
      const head = document.createElement('div'); head.className = 'sub-card-head';
      const btns = document.createElement('div'); btns.style.cssText = 'display:flex;gap:2px';
      const up = document.createElement('button'); up.className = 'mini-btn'; up.textContent = '↑'; up.disabled = idx === 0;
      up.onclick = () => { this.app.history.pushBefore(this.app.project, '上移形状操作'); [sd.operators[idx - 1], sd.operators[idx]] = [sd.operators[idx], sd.operators[idx - 1]]; this.app.compositor.invalidateAllCaches(); this.render(); this.app.renderNow(false); };
      const dn = document.createElement('button'); dn.className = 'mini-btn'; dn.textContent = '↓'; dn.disabled = idx === sd.operators.length - 1;
      dn.onclick = () => { this.app.history.pushBefore(this.app.project, '下移形状操作'); [sd.operators[idx + 1], sd.operators[idx]] = [sd.operators[idx], sd.operators[idx + 1]]; this.app.compositor.invalidateAllCaches(); this.render(); this.app.renderNow(false); };
      const del = document.createElement('button'); del.className = 'mini-btn danger'; del.textContent = '删';
      del.onclick = () => { this.app.history.pushBefore(this.app.project, '删除形状操作'); sd.operators.splice(idx, 1); this.app.compositor.invalidateAllCaches(); this.render(); this.app.renderNow(false); };
      btns.append(up, dn, del);
      head.append(document.createTextNode(op.name), btns);
      card.appendChild(head);
      if (op.type === 'trim') {
        ['start', 'end', 'offset'].forEach((k) => {
          const r = this._mkAnimPropRow(comp, layer, k === 'start' ? '起点%' : k === 'end' ? '终点%' : '偏移°', `shapeData.operators.${idx}.${k}`);
          if (r) card.appendChild(r);
        });
      } else if (op.type === 'repeater') {
        [['副本', 'copies'], ['X间距', 'offsetX'], ['Y间距', 'offsetY'], ['旋转', 'rotation'], ['缩放%', 'scale']].forEach(([l, k]) => {
          const r = this._mkAnimPropRow(comp, layer, l, `shapeData.operators.${idx}.${k}`); if (r) card.appendChild(r);
        });
      } else if (op.type === 'boolean') {
        const mSel = document.createElement('select'); mSel.className = 'sel-inp';
        [['union', '并集'], ['difference', '差集'], ['intersect', '交集']].forEach(([v, l]) => {
          const o = document.createElement('option'); o.value = v; o.textContent = l; if (op.mode === v) o.selected = true; mSel.appendChild(o);
        });
        mSel.onchange = () => { this.app.history.pushBefore(this.app.project, '更改布尔模式'); op.mode = mSel.value; this.app.compositor.invalidateAllCaches(); this.app.renderNow(false); };
        card.appendChild(mkSimpleRow('布尔模式', mSel));
        const tSel = document.createElement('select'); tSel.className = 'sel-inp';
        (sd.items || []).forEach((it, ii) => {
          const o = document.createElement('option'); o.value = ii; o.textContent = `${ii}: ${it.name}`;
          if ((op.targetIndex ?? 1) === ii) o.selected = true;
          tSel.appendChild(o);
        });
        tSel.onchange = () => { this.app.history.pushBefore(this.app.project, '更改布尔目标'); op.targetIndex = parseInt(tSel.value, 10) || 0; this.app.compositor.invalidateAllCaches(); this.app.renderNow(false); };
        card.appendChild(mkSimpleRow('目标轮廓', tSel));
      }
      og.body.appendChild(card);
    });
    this.body.append(g.el, og.el);
  }

  _buildSolid3DPanel(comp, layer) {
    const sd = layer.solid3dData;
    const sg = this._mkGroup('几何来源与挤出');
    const srcSel = document.createElement('select'); srcSel.className = 'sel-inp';
    [['node', '程序节点输出'], ['text', '直接文字字形'], ['preset', '参数化实体'], ['textLayer', '引用文字图层'], ['shapeLayer', '引用形状图层']].forEach(([v, l]) => {
      const o = document.createElement('option'); o.value = v; o.textContent = l; if (sd.source.kind === v) o.selected = true; srcSel.appendChild(o);
    });
    srcSel.onchange = () => {
      this.app.history.pushBefore(this.app.project, '切换三维几何源');
      sd.source.kind = srcSel.value;
      this.app.compositor.invalidateAllCaches();
      this.render(); this.app.renderNow(false);
    };
    sg.body.appendChild(mkSimpleRow('几何来源', srcSel));

    // Direct quick editor for hero node text if linked to a textSource node!
    if (sd.source.kind === 'node') {
      const txtNode = comp.nodeGraph?.nodes?.find((n) => n.type === 'textSource');
      if (txtNode) {
        const ti = document.createElement('input'); ti.type = 'text'; ti.className = 'txt-inp'; ti.value = txtNode.params.text || '';
        ti.title = '修改此汉字，将重新生成书写轮廓、三维字块、变形与火星！';
        ti.onchange = () => {
          this.app.history.pushBefore(this.app.project, '更换源文字');
          txtNode.params.text = ti.value || '鼎';
          invalidateNodeCache();
          invalidateParticleCache();
          this.app.compositor.invalidateAllCaches();
          this.app.renderNow(false);
        };
        sg.body.appendChild(mkSimpleRow('源汉字', ti));
      }
      const goNodes = document.createElement('button'); goNodes.className = 'mini-btn'; goNodes.textContent = '在程序节点视图中编辑';
      goNodes.onclick = () => this.app.setBottomTab('nodes');
      sg.body.appendChild(goNodes);
    } else if (sd.source.kind === 'text') {
      const ti = document.createElement('input'); ti.type = 'text'; ti.className = 'txt-inp'; ti.value = sd.source.text || '';
      ti.onchange = () => { this.app.history.pushBefore(this.app.project, '修改实体文字'); sd.source.text = ti.value; this.app.compositor.invalidateAllCaches(); invalidateParticleCache(); this.app.renderNow(false); };
      sg.body.appendChild(mkSimpleRow('文字', ti));
    } else if (sd.source.kind === 'preset') {
      const prSel = document.createElement('select'); prSel.className = 'sel-inp';
      [['box', '立方体'], ['ring', '带孔圆环'], ['gear', '齿轮'], ['anvil', '铁砧'], ['hammer', '锻锤'], ['plane', '平面'], ['sphere', '球体'], ['cylinder', '圆柱']].forEach(([v, l]) => {
        const o = document.createElement('option'); o.value = v; o.textContent = l;
        if ((sd.source.preset || 'box') === v) o.selected = true;
        prSel.appendChild(o);
      });
      prSel.onchange = () => { this.app.history.pushBefore(this.app.project, '切换预设几何'); sd.source.preset = prSel.value; this.app.compositor.invalidateAllCaches(); invalidateParticleCache(); this.app.renderNow(false); };
      sg.body.appendChild(mkSimpleRow('预设几何', prSel));
    } else if (sd.source.kind === 'textLayer' || sd.source.kind === 'shapeLayer') {
      const wantType = sd.source.kind === 'textLayer' ? 'text' : 'shape';
      const lSel = document.createElement('select'); lSel.className = 'sel-inp';
      const none = document.createElement('option'); none.value = ''; none.textContent = '（请选择引用图层）'; lSel.appendChild(none);
      for (const other of comp.layers) {
        if (other.type !== wantType) continue;
        const o = document.createElement('option'); o.value = other.id; o.textContent = other.name;
        if (sd.source.refId === other.id) o.selected = true;
        lSel.appendChild(o);
      }
      lSel.onchange = () => { this.app.history.pushBefore(this.app.project, '更换实体引用图层'); sd.source.refId = lSel.value || null; this.app.compositor.invalidateAllCaches(); invalidateParticleCache(); this.app.renderNow(false); };
      sg.body.appendChild(mkSimpleRow('引用图层', lSel));
    }

    ['depth', 'bevelSize', 'bevelThickness'].forEach((k) => {
      const r = this._mkAnimPropRow(comp, layer, k === 'depth' ? '厚度' : k === 'bevelSize' ? '倒角宽' : '倒角厚', `solid3dData.extrude.${k}`);
      if (r) sg.body.appendChild(r);
    });
    this.body.appendChild(sg.el);

    // Material
    const mg = this._mkGroup('PBR 材质');
    [['基础色', 'baseColor'], ['金属度', 'metallic', { min: 0, max: 1, step: 0.05 }], ['粗糙度', 'roughness', { min: 0.04, max: 1, step: 0.04 }], ['自发光色', 'emissiveColor'], ['发光强度', 'emissiveIntensity'], ['炽热度', 'heatAmount', { min: 0, max: 1, step: 0.05 }], ['透明度', 'opacity', { min: 0, max: 1, step: 0.05 }]].forEach(([l, k, o]) => {
      const r = this._mkAnimPropRow(comp, layer, l, `solid3dData.material.${k}`, o);
      if (r) mg.body.appendChild(r);
    });
    const patSel = document.createElement('select'); patSel.className = 'sel-inp';
    [['none', '光滑纯色'], ['brushed', '拉丝金属'], ['hammered', '锻打锤纹'], ['grid', '铁砧刻度']].forEach(([v, l]) => {
      const o = document.createElement('option'); o.value = v; o.textContent = l; if ((sd.material.surfacePattern || 'none') === v) o.selected = true; patSel.appendChild(o);
    });
    patSel.onchange = () => { this.app.history.pushBefore(this.app.project, '切换表面纹理'); sd.material.surfacePattern = patSel.value; this.app.renderNow(false); };
    mg.body.appendChild(mkSimpleRow('表面纹理', patSel));
    const wo = this._mkAnimPropRow(comp, layer, '线框叠加', 'solid3dData.wireframeOverlay', { min: 0, max: 1, step: 0.05 });
    if (wo) mg.body.appendChild(wo);
    const shRow = document.createElement('div'); shRow.style.cssText = 'display:flex;gap:10px;font-size:10.5px';
    const c1 = document.createElement('input'); c1.type = 'checkbox'; c1.checked = !!sd.castShadow; c1.onchange = () => { this.app.history.pushBefore(this.app.project, '切换投射阴影'); sd.castShadow = c1.checked; this.app.renderNow(false); };
    const c2 = document.createElement('input'); c2.type = 'checkbox'; c2.checked = !!sd.receiveShadow; c2.onchange = () => { this.app.history.pushBefore(this.app.project, '切换接收阴影'); sd.receiveShadow = c2.checked; this.app.renderNow(false); };
    const l1 = document.createElement('label'); l1.append(c1, document.createTextNode(' 投射阴影'));
    const l2 = document.createElement('label'); l2.append(c2, document.createTextNode(' 接收阴影'));
    shRow.append(l1, l2);
    mg.body.appendChild(shRow);
    this.body.appendChild(mg.el);

    // Deformation (Bend / Twist / Dent / Field / Pins)
    const dg = this._mkGroup('几何变形与图钉');
    [['弯曲°', 'bend'], ['扭转°', 'twist'], ['场强度', 'fieldStrength']].forEach(([l, k]) => {
      const r = this._mkAnimPropRow(comp, layer, l, `solid3dData.deform.${k}`);
      if (r) dg.body.appendChild(r);
    });
    const axisRow = document.createElement('div'); axisRow.style.cssText = 'display:flex;gap:6px;align-items:center;font-size:10px;color:var(--text-2)';
    const mkAx = (lbl, propKey) => {
      const s = document.createElement('select'); s.className = 'sel-inp'; s.style.width = '50px';
      ['x', 'y', 'z'].forEach((ax) => {
        const o = document.createElement('option'); o.value = ax; o.textContent = ax.toUpperCase();
        if ((sd.deform[propKey] || 'y') === ax) o.selected = true;
        s.appendChild(o);
      });
      s.onchange = () => { this.app.history.pushBefore(this.app.project, `切换${lbl}`); sd.deform[propKey] = s.value; this.app.compositor.invalidateAllCaches(); invalidateParticleCache(); this.app.renderNow(false); };
      const w = document.createElement('span'); w.style.cssText = 'display:flex;align-items:center;gap:3px';
      w.append(document.createTextNode(lbl), s);
      return w;
    };
    axisRow.append(mkAx('弯曲轴', 'bendAxis'), mkAx('扭转轴', 'twistAxis'));
    dg.body.appendChild(axisRow);
    if (sd.deform.dent) {
      const dc = document.createElement('input'); dc.type = 'checkbox'; dc.checked = !!sd.deform.dent.enabled;
      dc.onchange = () => { this.app.history.pushBefore(this.app.project, '切换锤击凹陷'); sd.deform.dent.enabled = dc.checked; this.app.compositor.invalidateAllCaches(); invalidateParticleCache(); this.app.renderNow(false); };
      dg.body.appendChild(mkSimpleRow('锤击凹陷', dc));
      const dC = this._mkAnimPropRow(comp, layer, '凹陷中心', 'solid3dData.deform.dent.center', { dims: 3 }); if (dC) dg.body.appendChild(dC);
      const dR = this._mkAnimPropRow(comp, layer, '凹陷半径', 'solid3dData.deform.dent.radius', { min: 10 }); if (dR) dg.body.appendChild(dR);
      const d1 = this._mkAnimPropRow(comp, layer, '凹陷深度', 'solid3dData.deform.dent.depth'); if (d1) dg.body.appendChild(d1);
      const d2 = this._mkAnimPropRow(comp, layer, '震动波纹', 'solid3dData.deform.dent.ripple'); if (d2) dg.body.appendChild(d2);
    }
    // Linked Spatial Fields checkboxes (shared with particle simulation!)
    const fieldLayers = comp.layers.filter((l) => l.type === 'field');
    if (fieldLayers.length) {
      const fWrap = document.createElement('div');
      fWrap.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;font-size:10px';
      if (!Array.isArray(sd.deform.fieldIds)) sd.deform.fieldIds = [];
      for (const fl of fieldLayers) {
        const lbl = document.createElement('label');
        const chk = document.createElement('input');
        chk.type = 'checkbox';
        chk.checked = sd.deform.fieldIds.includes(fl.id);
        chk.onchange = () => {
          this.app.history.pushBefore(this.app.project, '切换作用空间场');
          if (chk.checked && !sd.deform.fieldIds.includes(fl.id)) sd.deform.fieldIds.push(fl.id);
          else sd.deform.fieldIds = sd.deform.fieldIds.filter((id) => id !== fl.id);
          this.app.compositor.invalidateAllCaches();
          invalidateParticleCache();
          this.app.renderNow(false);
        };
        lbl.append(chk, document.createTextNode(` ${fl.name}`));
        fWrap.appendChild(lbl);
      }
      dg.body.appendChild(mkSimpleRow('作用空间场', fWrap));
    }
    const pinBtn = document.createElement('button'); pinBtn.className = 'mini-btn'; pinBtn.textContent = '使用图钉工具在表面点击添加图钉 (Q)';
    pinBtn.onclick = () => this.app.setTool('pin');
    dg.body.appendChild(pinBtn);
    if (sd.deform.pins?.length) {
      sd.deform.pins.forEach((p, idx) => {
        const pc = document.createElement('div'); pc.className = 'sub-card';
        const ph = document.createElement('div'); ph.className = 'sub-card-head';
        const del = document.createElement('button'); del.className = 'mini-btn danger'; del.textContent = '删';
        del.onclick = () => { this.app.history.pushBefore(this.app.project, '删除图钉'); sd.deform.pins.splice(idx, 1); this.app.compositor.invalidateAllCaches(); invalidateParticleCache(); this.render(); this.app.renderNow(false); };
        ph.append(document.createTextNode(`图钉 ${idx + 1}`), del);
        pc.appendChild(ph);
        const pr = this._mkAnimPropRow(comp, layer, '位置', `solid3dData.deform.pins.${idx}.position`, { dims: 3 }); if (pr) pc.appendChild(pr);
        const prot = this._mkAnimPropRow(comp, layer, '旋转°', `solid3dData.deform.pins.${idx}.rotation`); if (prot) pc.appendChild(prot);
        const psc = this._mkAnimPropRow(comp, layer, '缩放%', `solid3dData.deform.pins.${idx}.scale`); if (psc) pc.appendChild(psc);
        const radI = document.createElement('input'); radI.type = 'number'; radI.className = 'num-inp'; radI.value = p.radius ?? 220;
        radI.onchange = () => { this.app.history.pushBefore(this.app.project, '修改图钉半径'); p.radius = Math.max(20, parseFloat(radI.value) || 220); this.app.compositor.invalidateAllCaches(); invalidateParticleCache(); this.app.renderNow(false); };
        pc.appendChild(mkSimpleRow('影响半径', radI));
        dg.body.appendChild(pc);
      });
    }
    this.body.appendChild(dg.el);
  }

  _buildCameraPanel(comp, layer) {
    const g = this._mkGroup('摄像机与景深');
    [['目标点', 'cameraData.target', { dims: 3 }], ['视角 FOV', 'cameraData.fov'], ['对焦距离', 'cameraData.focusDistance'], ['光圈 (景深)', 'cameraData.aperture', { step: 0.4, min: 0 }]].forEach(([l, p, o]) => {
      const r = this._mkAnimPropRow(comp, layer, l, p, o);
      if (r) g.body.appendChild(r);
    });
    this.body.appendChild(g.el);
  }

  _buildLightPanel(comp, layer) {
    const ld = layer.lightData;
    const g = this._mkGroup('灯光参数');
    const tSel = document.createElement('select'); tSel.className = 'sel-inp';
    [['directional', '平行光'], ['point', '点光源']].forEach(([v, l]) => {
      const o = document.createElement('option'); o.value = v; o.textContent = l; if (ld.lightType === v) o.selected = true; tSel.appendChild(o);
    });
    tSel.onchange = () => { this.app.history.pushBefore(this.app.project, '切换光源类型'); ld.lightType = tSel.value; this.app.renderNow(false); };
    g.body.appendChild(mkSimpleRow('光源类型', tSel));
    [['颜色', 'lightData.color'], ['强度', 'lightData.intensity', { step: 0.1 }], ['目标点', 'lightData.target', { dims: 3 }]].forEach(([l, p, o]) => {
      const r = this._mkAnimPropRow(comp, layer, l, p, o); if (r) g.body.appendChild(r);
    });
    const cs = document.createElement('input'); cs.type = 'checkbox'; cs.checked = !!ld.castShadow;
    cs.onchange = () => { this.app.history.pushBefore(this.app.project, '切换灯光阴影'); ld.castShadow = cs.checked; this.app.renderNow(false); };
    g.body.appendChild(mkSimpleRow('投射阴影', cs));
    this.body.appendChild(g.el);
  }

  _buildFieldPanel(comp, layer) {
    const fd = layer.fieldData;
    const g = this._mkGroup('空间场参数 (作用于几何顶点与粒子)');
    const tSel = document.createElement('select'); tSel.className = 'sel-inp';
    [['distance', '距离衰减'], ['noise', '噪波扰动'], ['vortex', '旋涡场']].forEach(([v, l]) => {
      const o = document.createElement('option'); o.value = v; o.textContent = l; if (fd.fieldType === v) o.selected = true; tSel.appendChild(o);
    });
    tSel.onchange = () => { this.app.history.pushBefore(this.app.project, '切换空间场类型'); fd.fieldType = tSel.value; this.app.compositor.invalidateAllCaches(); invalidateParticleCache(); this.render(); this.app.renderNow(false); };
    g.body.appendChild(mkSimpleRow('场类型', tSel));
    if (fd.fieldType === 'vortex') {
      const axSel = document.createElement('select'); axSel.className = 'sel-inp';
      const ax = fd.axis || [0, 1, 0];
      const curKey = ax[0] > 0.5 ? 'x' : ax[2] > 0.5 ? 'z' : 'y';
      [['y', 'Y 轴 (竖直旋涡)'], ['z', 'Z 轴 (画面旋涡)'], ['x', 'X 轴 (水平旋涡)']].forEach(([v, l]) => {
        const o = document.createElement('option'); o.value = v; o.textContent = l; if (curKey === v) o.selected = true; axSel.appendChild(o);
      });
      axSel.onchange = () => {
        this.app.history.pushBefore(this.app.project, '修改旋涡轴');
        fd.axis = axSel.value === 'x' ? [1, 0, 0] : axSel.value === 'z' ? [0, 0, 1] : [0, 1, 0];
        this.app.compositor.invalidateAllCaches(); invalidateParticleCache(); this.app.renderNow(false);
      };
      g.body.appendChild(mkSimpleRow('旋涡轴', axSel));
    }
    [['强度', 'fieldData.strength'], ['影响半径', 'fieldData.radius'], ['衰减指数', 'fieldData.falloff', { step: 0.1 }], ['噪波频率', 'fieldData.frequency', { step: 0.002 }]].forEach(([l, p, o]) => {
      const r = this._mkAnimPropRow(comp, layer, l, p, o); if (r) g.body.appendChild(r);
    });
    this.body.appendChild(g.el);
  }

  _buildParticlePanel(comp, layer) {
    const pd = layer.particleData;
    const addEmBtn = document.createElement('button'); addEmBtn.className = 'mini-btn'; addEmBtn.textContent = '+ 发射器';
    addEmBtn.onclick = () => {
      this.app.history.pushBefore(this.app.project, '添加粒子发射器');
      if (!Array.isArray(pd.emitters)) pd.emitters = [];
      pd.emitters.push({
        id: createId('emit'),
        name: `发射器 ${pd.emitters.length + 1}`,
        enabled: true,
        sourceType: 'point',
        sourceLayerId: null,
        sourceNodeId: null,
        offset: prop([0, 0, 0], { kind: 'vec3' }),
        rate: prop(60, { kind: 'number' }),
        bursts: [],
        speed: prop(240, { kind: 'number' }),
        speedSpread: 0.35,
        direction: prop([0, 1, 0], { kind: 'vec3' }),
        coneAngle: 55,
        life: prop(1.6, { kind: 'number' }),
        lifeSpread: 0.3,
        drag: 0.55,
        sizeStart: 6,
        sizeEnd: 1.5,
        colorStart: '#fff2b2',
        colorMid: '#ff7a18',
        colorEnd: '#6b1408',
        alphaStart: 1,
        alphaEnd: 0,
        inheritVelocity: 0.3,
      });
      invalidateParticleCache(layer.id); this.render(); this.app.renderNow(false);
    };
    const g = this._mkGroup('粒子模拟与拖尾', addEmBtn);
    const seedI = document.createElement('input'); seedI.type = 'number'; seedI.className = 'num-inp'; seedI.value = pd.seed;
    seedI.onchange = () => { this.app.history.pushBefore(this.app.project, '修改随机种子'); pd.seed = parseInt(seedI.value, 10) || 1; invalidateParticleCache(layer.id); this.app.renderNow(false); };
    g.body.appendChild(mkSimpleRow('随机种子', seedI));
    if (!pd.trail) pd.trail = { enabled: true, length: 8, width: 4, color: '#ff942e', fade: 0.85 };
    const trChk = document.createElement('input'); trChk.type = 'checkbox'; trChk.checked = !!pd.trail.enabled;
    trChk.onchange = () => { this.app.history.pushBefore(this.app.project, '切换粒子拖尾'); pd.trail.enabled = trChk.checked; this.app.renderNow(false); };
    g.body.appendChild(mkSimpleRow('启用拖尾', trChk));
    const trLen = document.createElement('input'); trLen.type = 'number'; trLen.className = 'num-inp'; trLen.value = pd.trail.length ?? 8;
    trLen.onchange = () => { this.app.history.pushBefore(this.app.project, '修改拖尾长度'); pd.trail.length = Math.max(1, parseInt(trLen.value, 10) || 6); invalidateParticleCache(layer.id); this.app.renderNow(false); };
    const trW = document.createElement('input'); trW.type = 'number'; trW.className = 'num-inp'; trW.step = '0.5'; trW.value = pd.trail.width ?? 4;
    trW.onchange = () => { this.app.history.pushBefore(this.app.project, '修改拖尾宽度'); pd.trail.width = Math.max(0.5, parseFloat(trW.value) || 4); this.app.renderNow(false); };
    const trCol = document.createElement('input'); trCol.type = 'color'; trCol.className = 'col-inp'; trCol.value = pd.trail.color || '#ff942e';
    trCol.onchange = () => { this.app.history.pushBefore(this.app.project, '修改拖尾颜色'); pd.trail.color = trCol.value; this.app.renderNow(false); };
    const trFade = document.createElement('input'); trFade.type = 'number'; trFade.className = 'num-inp'; trFade.step = '0.05'; trFade.min = '0'; trFade.max = '1'; trFade.value = pd.trail.fade ?? 0.85;
    trFade.onchange = () => { this.app.history.pushBefore(this.app.project, '修改拖尾消退'); pd.trail.fade = Math.max(0, Math.min(1, parseFloat(trFade.value) || 0.85)); this.app.renderNow(false); };
    const trWrap = document.createElement('div'); trWrap.style.cssText = 'display:flex;gap:3px;width:100%;align-items:center';
    trWrap.append(trLen, trW, trFade, trCol);
    g.body.appendChild(mkSimpleRow('拖尾长/宽/退', trWrap));

    // Shared Spatial Fields for particles
    const fieldLayers = comp.layers.filter((l) => l.type === 'field');
    if (fieldLayers.length) {
      const fWrap = document.createElement('div');
      fWrap.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;font-size:10px';
      if (!Array.isArray(pd.fieldIds)) pd.fieldIds = [];
      for (const fl of fieldLayers) {
        const lbl = document.createElement('label');
        const chk = document.createElement('input');
        chk.type = 'checkbox';
        chk.checked = pd.fieldIds.includes(fl.id);
        chk.onchange = () => {
          this.app.history.pushBefore(this.app.project, '切换粒子空间场');
          if (chk.checked && !pd.fieldIds.includes(fl.id)) pd.fieldIds.push(fl.id);
          else pd.fieldIds = pd.fieldIds.filter((id) => id !== fl.id);
          invalidateParticleCache(layer.id);
          this.app.renderNow(false);
        };
        lbl.append(chk, document.createTextNode(` ${fl.name}`));
        fWrap.appendChild(lbl);
      }
      g.body.appendChild(mkSimpleRow('空间场', fWrap));
    }

    (pd.emitters || []).forEach((em, idx) => {
      const c = document.createElement('div'); c.className = 'sub-card';
      const head = document.createElement('div'); head.className = 'sub-card-head';
      const en = document.createElement('input'); en.type = 'checkbox'; en.checked = em.enabled !== false;
      en.onchange = () => { this.app.history.pushBefore(this.app.project, '切换发射器'); em.enabled = en.checked; invalidateParticleCache(layer.id); this.app.renderNow(false); };
      const title = document.createElement('span'); title.style.cssText = 'display:flex;align-items:center;gap:4px';
      title.append(en, document.createTextNode(`发射器: ${em.name}`));
      const delEm = document.createElement('button'); delEm.className = 'mini-btn danger'; delEm.textContent = '删';
      delEm.disabled = pd.emitters.length <= 1;
      delEm.onclick = () => { this.app.history.pushBefore(this.app.project, '删除发射器'); pd.emitters.splice(idx, 1); invalidateParticleCache(layer.id); this.render(); this.app.renderNow(false); };
      head.append(title, delEm);
      c.appendChild(head);
      const stSel = document.createElement('select'); stSel.className = 'sel-inp';
      [['point', '点发射'], ['curve', '曲线/轮廓'], ['surface', '变形几何表面'], ['node', '程序节点几何']].forEach(([v, l]) => {
        const o = document.createElement('option'); o.value = v; o.textContent = l; if (em.sourceType === v) o.selected = true; stSel.appendChild(o);
      });
      stSel.onchange = () => { this.app.history.pushBefore(this.app.project, '切换发射源'); em.sourceType = stSel.value; invalidateParticleCache(layer.id); this.render(); this.app.renderNow(false); };
      c.appendChild(mkSimpleRow('发射源', stSel));
      if (em.sourceType === 'curve' || em.sourceType === 'surface') {
        const slSel = document.createElement('select'); slSel.className = 'sel-inp';
        const none = document.createElement('option'); none.value = ''; none.textContent = '（请选择源图层）'; slSel.appendChild(none);
        for (const other of comp.layers) {
          const ok = em.sourceType === 'surface' ? other.type === 'solid3d' : (other.type === 'shape' || other.type === 'text');
          if (!ok) continue;
          const o = document.createElement('option'); o.value = other.id; o.textContent = other.name;
          if (em.sourceLayerId === other.id) o.selected = true;
          slSel.appendChild(o);
        }
        slSel.onchange = () => { this.app.history.pushBefore(this.app.project, '更换发射源图层'); em.sourceLayerId = slSel.value || null; invalidateParticleCache(layer.id); this.app.renderNow(false); };
        c.appendChild(mkSimpleRow('源图层', slSel));
      } else if (em.sourceType === 'node') {
        const ndSel = document.createElement('select'); ndSel.className = 'sel-inp';
        const none = document.createElement('option'); none.value = ''; none.textContent = '（请选择几何节点）'; ndSel.appendChild(none);
        for (const n of comp.nodeGraph?.nodes || []) {
          if (n.type !== 'extrude' && n.type !== 'geoOutput' && n.type !== 'presetSolid' && n.type !== 'deformGeo' && n.type !== 'mergeGeo' && n.type !== 'transformGeo') continue;
          const o = document.createElement('option'); o.value = n.id; o.textContent = n.name;
          if (em.sourceNodeId === n.id) o.selected = true;
          ndSel.appendChild(o);
        }
        ndSel.onchange = () => { this.app.history.pushBefore(this.app.project, '更换发射源节点'); em.sourceNodeId = ndSel.value || null; invalidateParticleCache(layer.id); this.app.renderNow(false); };
        c.appendChild(mkSimpleRow('源节点', ndSel));
      }
      const rt = this._mkAnimPropRow(comp, layer, '速率', `particleData.emitters.${idx}.rate`); if (rt) c.appendChild(rt);
      const sp = this._mkAnimPropRow(comp, layer, '初速度', `particleData.emitters.${idx}.speed`); if (sp) c.appendChild(sp);
      const dr = this._mkAnimPropRow(comp, layer, '方向', `particleData.emitters.${idx}.direction`, { dims: 3, step: 0.1 }); if (dr) c.appendChild(dr);
      const lf = this._mkAnimPropRow(comp, layer, '寿命(秒)', `particleData.emitters.${idx}.life`); if (lf) c.appendChild(lf);
      // Drag & cone angle
      const physWrap = document.createElement('div'); physWrap.style.cssText = 'display:flex;gap:3px;width:100%';
      const dragI = document.createElement('input'); dragI.type = 'number'; dragI.className = 'num-inp'; dragI.step = '0.05'; dragI.min = '0'; dragI.title = '空气阻力'; dragI.value = em.drag ?? 0.55;
      dragI.onchange = () => { this.app.history.pushBefore(this.app.project, '修改空气阻力'); em.drag = Math.max(0, parseFloat(dragI.value) || 0); invalidateParticleCache(layer.id); this.app.renderNow(false); };
      const coneI = document.createElement('input'); coneI.type = 'number'; coneI.className = 'num-inp'; coneI.step = '5'; coneI.min = '0'; coneI.max = '180'; coneI.title = '发散角(°)'; coneI.value = em.coneAngle ?? 60;
      coneI.onchange = () => { this.app.history.pushBefore(this.app.project, '修改发散角'); em.coneAngle = Math.max(0, Math.min(180, parseFloat(coneI.value) || 0)); invalidateParticleCache(layer.id); this.app.renderNow(false); };
      physWrap.append(dragI, coneI);
      c.appendChild(mkSimpleRow('阻力/发散°', physWrap));
      // Size & alpha over life
      const saWrap = document.createElement('div'); saWrap.style.cssText = 'display:flex;gap:3px;width:100%';
      const mkNum = (val, title, step, fn) => {
        const i = document.createElement('input'); i.type = 'number'; i.className = 'num-inp'; i.step = String(step); i.title = title; i.value = val;
        i.onchange = () => { fn(parseFloat(i.value)); invalidateParticleCache(layer.id); this.app.renderNow(false); };
        return i;
      };
      saWrap.append(
        mkNum(em.sizeStart ?? 7, '起始大小', 0.5, (v) => { this.app.history.pushBefore(this.app.project, '修改粒子起始大小'); em.sizeStart = Math.max(0.5, v || 1); }),
        mkNum(em.sizeEnd ?? 1.5, '结束大小', 0.5, (v) => { this.app.history.pushBefore(this.app.project, '修改粒子结束大小'); em.sizeEnd = Math.max(0, v || 0); }),
        mkNum(em.alphaStart ?? 1, '起始透明', 0.1, (v) => { this.app.history.pushBefore(this.app.project, '修改粒子起始透明'); em.alphaStart = Math.max(0, Math.min(1, Number.isFinite(v) ? v : 1)); }),
        mkNum(em.alphaEnd ?? 0, '结束透明', 0.1, (v) => { this.app.history.pushBefore(this.app.project, '修改粒子结束透明'); em.alphaEnd = Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0)); })
      );
      c.appendChild(mkSimpleRow('大小/透明', saWrap));
      // Color over life (start / mid / end)
      const colWrap = document.createElement('div'); colWrap.style.cssText = 'display:flex;gap:4px;align-items:center';
      [['colorStart', '#fff2b2', '初生色'], ['colorMid', '#ff7a18', '中段色'], ['colorEnd', '#6b1408', '熄灭色']].forEach(([ck, def, ttl]) => {
        const ci = document.createElement('input'); ci.type = 'color'; ci.className = 'col-inp'; ci.value = em[ck] || def; ci.title = ttl;
        ci.onchange = () => { this.app.history.pushBefore(this.app.project, `修改粒子${ttl}`); em[ck] = ci.value; invalidateParticleCache(layer.id); this.app.renderNow(false); };
        colWrap.appendChild(ci);
      });
      c.appendChild(mkSimpleRow('寿命渐变色', colWrap));
      // Timed Bursts (editable list exposing exact hammer-strike spark explosions!)
      const bHead = document.createElement('div'); bHead.style.cssText = 'display:flex;align-items:center;justify-content:space-between;margin-top:3px;font-size:10px;color:var(--text-2)';
      const addB = document.createElement('button'); addB.className = 'mini-btn'; addB.style.height = '18px'; addB.style.fontSize = '9.5px'; addB.textContent = '+ 爆发';
      addB.onclick = () => {
        this.app.history.pushBefore(this.app.project, '添加粒子爆发');
        if (!Array.isArray(em.bursts)) em.bursts = [];
        em.bursts.push({ id: createId('burst'), time: Number(this.app.currentTime.toFixed(2)), count: 120, speedMul: 1.0, coneAngle: 120 });
        invalidateParticleCache(layer.id); this.render(); this.app.renderNow(false);
      };
      bHead.append(document.createTextNode('爆发脉冲 (秒 / 数量 / 倍速)'), addB);
      c.appendChild(bHead);
      (em.bursts || []).forEach((b, bIdx) => {
        const br = document.createElement('div');
        br.style.cssText = 'display:grid;grid-template-columns:14px 1fr 1fr 1fr 18px;gap:2px;align-items:center;font-size:9.5px';
        const bNum = document.createElement('span'); bNum.style.color = 'var(--text-2)'; bNum.textContent = `${bIdx + 1}`;
        const bt = document.createElement('input'); bt.type = 'number'; bt.className = 'num-inp'; bt.step = '0.05'; bt.title = '爆发时间(秒)'; bt.value = b.time ?? 0;
        bt.onchange = () => { this.app.history.pushBefore(this.app.project, '修改爆发时间'); b.time = Math.max(0, parseFloat(bt.value) || 0); invalidateParticleCache(layer.id); this.app.renderNow(false); };
        const bc = document.createElement('input'); bc.type = 'number'; bc.className = 'num-inp'; bc.min = '1'; bc.max = '800'; bc.title = '爆发粒子数'; bc.value = b.count ?? 100;
        bc.onchange = () => { this.app.history.pushBefore(this.app.project, '修改爆发数量'); b.count = Math.max(1, Math.min(800, parseInt(bc.value, 10) || 100)); invalidateParticleCache(layer.id); this.app.renderNow(false); };
        const bs = document.createElement('input'); bs.type = 'number'; bs.className = 'num-inp'; bs.step = '0.05'; bs.min = '0.1'; bs.max = '3'; bs.title = '速度倍率'; bs.value = b.speedMul ?? 1;
        bs.onchange = () => { this.app.history.pushBefore(this.app.project, '修改爆发倍速'); b.speedMul = Math.max(0.1, Math.min(3, parseFloat(bs.value) || 1)); invalidateParticleCache(layer.id); this.app.renderNow(false); };
        const bDel = document.createElement('button'); bDel.className = 'mini-btn danger'; bDel.style.padding = '0'; bDel.textContent = '×';
        bDel.onclick = () => { this.app.history.pushBefore(this.app.project, '删除粒子爆发'); em.bursts.splice(bIdx, 1); invalidateParticleCache(layer.id); this.render(); this.app.renderNow(false); };
        br.append(bNum, bt, bc, bs, bDel);
        c.appendChild(br);
      });
      g.body.appendChild(c);
    });

    // Particle Colliders (moving plane / deformed 3D solid mesh!)
    const addColSel = document.createElement('select'); addColSel.className = 'sel-inp'; addColSel.style.width = '98px';
    addColSel.innerHTML = '<option value="">+ 添加碰撞体</option><option value="plane">碰撞平面</option><option value="solid">三维实体网格</option>';
    addColSel.onchange = () => {
      if (!addColSel.value) return;
      this.app.history.pushBefore(this.app.project, '添加碰撞体');
      if (!Array.isArray(pd.collisions)) pd.collisions = [];
      const firstSolid = comp.layers.find((l) => l.type === 'solid3d');
      pd.collisions.push(
        addColSel.value === 'plane'
          ? { id: createId('col'), name: `平面碰撞 ${pd.collisions.length + 1}`, type: 'plane', enabled: true, layerId: null, point: [0, -240, 0], normal: [0, 1, 0], sizeX: 1200, sizeZ: 800, bounce: 0.55, friction: 0.25, colorShift: '#ffefad', lifeMul: 0.92, secondaryCount: 1 }
          : { id: createId('col'), name: `网格碰撞 ${pd.collisions.length + 1}`, type: 'solid', enabled: true, layerId: firstSolid?.id || null, bounce: 0.45, friction: 0.22, colorShift: '#ffcf70', lifeMul: 0.95, secondaryCount: 0 }
      );
      invalidateParticleCache(layer.id); this.render(); this.app.renderNow(false);
    };
    const cg = this._mkGroup('碰撞体 (平面 / 变形网格)', addColSel);
    (pd.collisions || []).forEach((col, cIdx) => {
      const cc = document.createElement('div'); cc.className = 'sub-card';
      const ch = document.createElement('div'); ch.className = 'sub-card-head';
      const cTitle = document.createElement('span'); cTitle.textContent = `${col.name} (${col.type === 'plane' ? '平面' : '网格'})`;
      const cDel = document.createElement('button'); cDel.className = 'mini-btn danger'; cDel.textContent = '删';
      cDel.onclick = () => { this.app.history.pushBefore(this.app.project, '删除碰撞体'); pd.collisions.splice(cIdx, 1); invalidateParticleCache(layer.id); this.render(); this.app.renderNow(false); };
      ch.append(cTitle, cDel);
      cc.appendChild(ch);
      if (col.type === 'solid' || col.type === 'box' || col.type === 'plane') {
        const lSel = document.createElement('select'); lSel.className = 'sel-inp';
        const none = document.createElement('option'); none.value = ''; none.textContent = col.type === 'plane' ? '（固定世界平面）' : '（请选择三维实体）'; lSel.appendChild(none);
        for (const other of comp.layers) {
          if (col.type !== 'plane' && other.type !== 'solid3d') continue;
          const o = document.createElement('option'); o.value = other.id; o.textContent = other.name;
          if (col.layerId === other.id) o.selected = true;
          lSel.appendChild(o);
        }
        lSel.onchange = () => { this.app.history.pushBefore(this.app.project, '更换碰撞目标'); col.layerId = lSel.value || null; invalidateParticleCache(layer.id); this.app.renderNow(false); };
        cc.appendChild(mkSimpleRow('目标图层', lSel));
      }
      const bInp = document.createElement('input'); bInp.type = 'number'; bInp.className = 'num-inp'; bInp.step = '0.05'; bInp.value = col.bounce ?? 0.5;
      bInp.onchange = () => { this.app.history.pushBefore(this.app.project, '修改碰撞弹性'); col.bounce = Math.max(0, Math.min(1.2, parseFloat(bInp.value) || 0.5)); invalidateParticleCache(layer.id); this.app.renderNow(false); };
      const fInp = document.createElement('input'); fInp.type = 'number'; fInp.className = 'num-inp'; fInp.step = '0.05'; fInp.value = col.friction ?? 0.25;
      fInp.onchange = () => { this.app.history.pushBefore(this.app.project, '修改碰撞摩擦'); col.friction = Math.max(0, Math.min(1, parseFloat(fInp.value) || 0.25)); invalidateParticleCache(layer.id); this.app.renderNow(false); };
      const sInp = document.createElement('input'); sInp.type = 'number'; sInp.className = 'num-inp'; sInp.min = '0'; sInp.max = '8'; sInp.value = col.secondaryCount ?? 0;
      sInp.onchange = () => { this.app.history.pushBefore(this.app.project, '修改次级火花数'); col.secondaryCount = Math.max(0, Math.min(8, parseInt(sInp.value, 10) || 0)); invalidateParticleCache(layer.id); this.app.renderNow(false); };
      const lmInp = document.createElement('input'); lmInp.type = 'number'; lmInp.className = 'num-inp'; lmInp.step = '0.05'; lmInp.min = '0.1'; lmInp.max = '1.5'; lmInp.value = col.lifeMul ?? 0.9;
      lmInp.onchange = () => { this.app.history.pushBefore(this.app.project, '修改碰撞寿命倍率'); col.lifeMul = Math.max(0.1, Math.min(1.5, parseFloat(lmInp.value) || 0.9)); invalidateParticleCache(layer.id); this.app.renderNow(false); };
      const csChk = document.createElement('input'); csChk.type = 'checkbox'; csChk.checked = !!col.colorShift; csChk.title = '碰撞时变色';
      const csCol = document.createElement('input'); csCol.type = 'color'; csCol.className = 'col-inp'; csCol.value = col.colorShift || '#ffd27a';
      csChk.onchange = () => { this.app.history.pushBefore(this.app.project, '切换碰撞变色'); col.colorShift = csChk.checked ? csCol.value : null; invalidateParticleCache(layer.id); this.app.renderNow(false); };
      csCol.onchange = () => { if (csChk.checked) { this.app.history.pushBefore(this.app.project, '修改碰撞变色'); col.colorShift = csCol.value; invalidateParticleCache(layer.id); this.app.renderNow(false); } };
      const csWrap = document.createElement('div'); csWrap.style.cssText = 'display:flex;gap:4px;align-items:center';
      csWrap.append(csChk, csCol, lmInp);
      cc.append(mkSimpleRow('弹性系数', bInp), mkSimpleRow('摩擦系数', fInp), mkSimpleRow('次级火花数', sInp), mkSimpleRow('变色/寿命倍率', csWrap));
      cg.body.appendChild(cc);
    });

    // Particle Forces (gravity / directional / attract / repel)
    const addFrc = document.createElement('button'); addFrc.className = 'mini-btn'; addFrc.textContent = '+ 添加力场';
    addFrc.onclick = () => {
      this.app.history.pushBefore(this.app.project, '添加粒子力场');
      if (!Array.isArray(pd.forces)) pd.forces = [];
      pd.forces.push({ id: createId('frc'), name: `力场 ${pd.forces.length + 1}`, type: 'attract', enabled: true, vector: [0, -520, 0], strength: 90000, center: [0, 0, 0] });
      invalidateParticleCache(layer.id); this.render(); this.app.renderNow(false);
    };
    const fg = this._mkGroup('力场', addFrc);
    (pd.forces || []).forEach((fc, idx) => {
      const fcard = document.createElement('div'); fcard.className = 'sub-card';
      const fh = document.createElement('div'); fh.className = 'sub-card-head';
      const tSel = document.createElement('select'); tSel.className = 'sel-inp'; tSel.style.width = '78px';
      [['gravity', '重力'], ['directional', '方向力'], ['attract', '吸引'], ['repel', '排斥']].forEach(([v, l]) => {
        const o = document.createElement('option'); o.value = v; o.textContent = l; if (fc.type === v) o.selected = true; tSel.appendChild(o);
      });
      tSel.onchange = () => { this.app.history.pushBefore(this.app.project, '切换粒子力场类型'); fc.type = tSel.value; invalidateParticleCache(layer.id); this.app.renderNow(false); };
      const del = document.createElement('button'); del.className = 'mini-btn danger'; del.textContent = '删';
      del.onclick = () => { this.app.history.pushBefore(this.app.project, '删除粒子力场'); pd.forces.splice(idx, 1); invalidateParticleCache(layer.id); this.render(); this.app.renderNow(false); };
      fh.append(document.createTextNode(fc.name), tSel, del);
      const strI = document.createElement('input'); strI.type = 'number'; strI.className = 'num-inp'; strI.value = fc.strength ?? 1;
      strI.onchange = () => { this.app.history.pushBefore(this.app.project, '修改力场强度'); fc.strength = parseFloat(strI.value) || 0; invalidateParticleCache(layer.id); this.app.renderNow(false); };
      fcard.append(fh, mkSimpleRow('强度系数', strI));
      fg.body.appendChild(fcard);
    });
    this.body.append(g.el, cg.el, fg.el);
  }

  _buildPrecompPanel(comp, layer) {
    const pc = layer.precompData;
    const g = this._mkGroup('预合成与时间重映射');
    const cSel = document.createElement('select'); cSel.className = 'sel-inp';
    for (const c of this.app.project.comps) {
      if (c.id === comp.id) continue;
      const o = document.createElement('option'); o.value = c.id; o.textContent = c.name; if (pc.compId === c.id) o.selected = true; cSel.appendChild(o);
    }
    cSel.onchange = () => { this.app.history.pushBefore(this.app.project, '更改引用合成'); pc.compId = cSel.value; this.app.renderNow(false); };
    g.body.appendChild(mkSimpleRow('引用合成', cSel));
    const stI = document.createElement('input'); stI.type = 'number'; stI.className = 'num-inp'; stI.step = '0.1'; stI.value = layer.startTime ?? 0;
    stI.onchange = () => { this.app.history.pushBefore(this.app.project, '修改起始偏移'); layer.startTime = parseFloat(stI.value) || 0; this.app.renderNow(false); };
    g.body.appendChild(mkSimpleRow('起始偏移(秒)', stI));
    const trChk = document.createElement('input'); trChk.type = 'checkbox'; trChk.checked = !!pc.timeRemap?.enabled;
    trChk.onchange = () => {
      this.app.history.pushBefore(this.app.project, '切换时间重映射');
      pc.timeRemap.enabled = trChk.checked;
      if (trChk.checked && pc.timeRemap.time.keyframes.length === 0) {
        const sub = this.app.project.comps.find((c) => c.id === pc.compId);
        const subDur = sub?.duration ?? comp.duration;
        pc.timeRemap.time.animated = true;
        pc.timeRemap.time.keyframes = [
          { id: createId('kf'), time: 0, value: 0, interpIn: 'linear', interpOut: 'linear', inInfluence: 33, outInfluence: 33 },
          { id: createId('kf'), time: comp.duration, value: subDur, interpIn: 'linear', interpOut: 'linear', inInfluence: 33, outInfluence: 33 },
        ];
      }
      this.render(); this.app.refreshTimeline(); this.app.renderNow(false);
    };
    g.body.appendChild(mkSimpleRow('时间重映射', trChk));
    if (pc.timeRemap?.enabled) {
      const r = this._mkAnimPropRow(comp, layer, '映射秒数', 'precompData.timeRemap.time', { step: 0.05 });
      if (r) g.body.appendChild(r);
    }
    this.body.appendChild(g.el);
  }

  _buildAudioPanel(comp, layer) {
    const ad = layer.audioData;
    const g = this._mkGroup('内置音色与事件');
    const iSel = document.createElement('select'); iSel.className = 'sel-inp';
    for (const opt of INSTRUMENT_OPTIONS) {
      const o = document.createElement('option'); o.value = opt.id; o.textContent = opt.label; if (ad.instrument === opt.id) o.selected = true; iSel.appendChild(o);
    }
    iSel.onchange = () => { this.app.history.pushBefore(this.app.project, '切换音色'); ad.instrument = iSel.value; this.app.refreshTimeline(); };
    g.body.appendChild(mkSimpleRow('音色类型', iSel));
    const gainR = this._mkAnimPropRow(comp, layer, '音量增益', 'audioData.gain', { min: 0, max: 1.5, step: 0.05 });
    if (gainR) g.body.appendChild(gainR);
    const addEv = document.createElement('button'); addEv.className = 'mini-btn'; addEv.textContent = '+ 在当前时间添加重音事件';
    addEv.onclick = () => {
      this.app.history.pushBefore(this.app.project, '添加音频事件');
      ad.events.push({ id: createId('ev'), time: Number(this.app.currentTime.toFixed(2)), duration: 0.8, pitch: 110, velocity: 0.85, timbre: 0.6 });
      this.render(); this.app.refreshTimeline();
    };
    g.body.appendChild(addEv);
    if ((ad.events || []).length) {
      const hdr = document.createElement('div');
      hdr.style.cssText = 'display:grid;grid-template-columns:16px 1fr 1fr 1fr 1fr 20px;gap:2px;font-size:9px;color:var(--text-2);text-align:center';
      hdr.innerHTML = '<span>#</span><span>秒</span><span>Hz</span><span>时长</span><span>力度</span><span></span>';
      g.body.appendChild(hdr);
    }
    (ad.events || []).forEach((ev, idx) => {
      const r = document.createElement('div'); r.style.cssText = 'display:grid;grid-template-columns:16px 1fr 1fr 1fr 1fr 20px;gap:2px;align-items:center;font-size:10px';
      const ti = document.createElement('input'); ti.type = 'number'; ti.className = 'num-inp'; ti.step = '0.05'; ti.title = '触发时间(秒)'; ti.value = ev.time;
      ti.onchange = () => { this.app.history.pushBefore(this.app.project, '修改音频时间'); ev.time = Math.max(0, parseFloat(ti.value) || 0); this.app.refreshTimeline(); };
      const pi = document.createElement('input'); pi.type = 'number'; pi.className = 'num-inp'; pi.title = '音高(Hz)'; pi.value = ev.pitch;
      pi.onchange = () => { this.app.history.pushBefore(this.app.project, '修改音频音高'); ev.pitch = Math.max(20, parseFloat(pi.value) || 110); };
      const di = document.createElement('input'); di.type = 'number'; di.className = 'num-inp'; di.step = '0.1'; di.title = '时长(秒)'; di.value = ev.duration ?? 0.6;
      di.onchange = () => { this.app.history.pushBefore(this.app.project, '修改音频时长'); ev.duration = Math.max(0.05, parseFloat(di.value) || 0.5); this.app.refreshTimeline(); };
      const vi = document.createElement('input'); vi.type = 'number'; vi.className = 'num-inp'; vi.step = '0.05'; vi.min = '0'; vi.max = '1'; vi.title = '力度(0-1)'; vi.value = ev.velocity ?? 0.8;
      vi.onchange = () => { this.app.history.pushBefore(this.app.project, '修改音频力度'); ev.velocity = Math.max(0, Math.min(1, parseFloat(vi.value) || 0.8)); this.app.refreshTimeline(); };
      const db = document.createElement('button'); db.className = 'mini-btn danger'; db.style.padding = '0'; db.textContent = '×';
      db.onclick = () => { this.app.history.pushBefore(this.app.project, '删除音频事件'); ad.events.splice(idx, 1); this.render(); this.app.refreshTimeline(); };
      const numLbl = document.createElement('span'); numLbl.style.color = 'var(--text-2)'; numLbl.textContent = `${idx + 1}`;
      r.append(numLbl, ti, pi, di, vi, db);
      g.body.appendChild(r);
    });
    this.body.appendChild(g.el);
  }

  _buildMasksPanel(comp, layer) {
    const addSel = document.createElement('select'); addSel.className = 'sel-inp'; addSel.style.width = '90px';
    addSel.innerHTML = '<option value="">+ 蒙版</option><option value="rect">矩形蒙版</option><option value="ellipse">椭圆蒙版</option><option value="path">自由路径</option>';
    addSel.onchange = () => {
      if (!addSel.value) return;
      this.app.history.pushBefore(this.app.project, '添加蒙版');
      const opts = addSel.value === 'path' ? { contours: [makePolygonContour(5, 210, 0, 0)], name: '蒙版 (自由路径)' } : {};
      layer.masks.push(makeMask(addSel.value, opts));
      this.render(); this.app.renderNow(false);
    };
    const mg = this._mkGroup('蒙版', addSel);
    (layer.masks || []).forEach((m, idx) => {
      const c = document.createElement('div'); c.className = 'sub-card';
      const head = document.createElement('div'); head.className = 'sub-card-head';
      const pathBtn = document.createElement('button');
      const isPAtKf = m.path?.animated && m.path.keyframes.some((k) => Math.abs(k.time - this.app.currentTime) < 0.02);
      pathBtn.className = `kf-btn${m.path?.animated ? ' animated' : ''}${isPAtKf ? ' at-kf' : ''}`;
      pathBtn.textContent = '◆';
      pathBtn.title = m.path?.animated ? '在当前时间添加/移除蒙版路径关键帧' : '开启蒙版路径关键帧动画（可用钢笔工具 P 拖动顶点）';
      pathBtn.onclick = () => {
        this.app.history.pushBefore(this.app.project, '蒙版路径关键帧');
        if (!m.path.animated) {
          m.path.animated = true;
          const cur = evalProp(comp, layer, `masks.${idx}.path`, m.path, this.app.currentTime);
          setPropValueAtTime(m.path, this.app.currentTime, structuredClone(cur));
        } else {
          const ei = m.path.keyframes.findIndex((k) => Math.abs(k.time - this.app.currentTime) < 0.02);
          if (ei >= 0 && m.path.keyframes.length > 1) m.path.keyframes.splice(ei, 1);
          else setPropValueAtTime(m.path, this.app.currentTime, structuredClone(evalProp(comp, layer, `masks.${idx}.path`, m.path, this.app.currentTime)));
        }
        this.app.refreshTimeline(); this.render(); this.app.renderNow(false);
      };
      const inv = document.createElement('label'); inv.style.cssText = 'font-weight:400;font-size:10px';
      const ichk = document.createElement('input'); ichk.type = 'checkbox'; ichk.checked = !!m.inverted;
      ichk.onchange = () => { this.app.history.pushBefore(this.app.project, '反转蒙版'); m.inverted = ichk.checked; this.app.renderNow(false); };
      inv.append(ichk, document.createTextNode('反转'));
      const editP = document.createElement('button'); editP.className = 'mini-btn'; editP.textContent = '点'; editP.title = '使用钢笔工具 (P) 在画布上拖动蒙版顶点';
      editP.onclick = () => this.app.setTool('pen');
      const del = document.createElement('button'); del.className = 'mini-btn danger'; del.textContent = '删';
      del.onclick = () => { this.app.history.pushBefore(this.app.project, '删除蒙版'); layer.masks.splice(idx, 1); this.render(); this.app.renderNow(false); };
      const rGrp = document.createElement('div'); rGrp.style.cssText = 'display:flex;align-items:center;gap:3px';
      rGrp.append(pathBtn, editP, inv, del);
      head.append(document.createTextNode(m.name), rGrp);
      c.appendChild(head);
      const fr = this._mkAnimPropRow(comp, layer, '羽化', `masks.${idx}.feather`); if (fr) c.appendChild(fr);
      const ex = this._mkAnimPropRow(comp, layer, '扩展', `masks.${idx}.expansion`); if (ex) c.appendChild(ex);
      const op = this._mkAnimPropRow(comp, layer, '不透明%', `masks.${idx}.opacity`); if (op) c.appendChild(op);
      mg.body.appendChild(c);
    });
    this.body.appendChild(mg.el);
  }

  _buildEffectsPanel(comp, layer) {
    const addSel = document.createElement('select'); addSel.className = 'sel-inp'; addSel.style.width = '90px';
    addSel.innerHTML = '<option value="">+ 效果</option><option value="blur">高斯模糊</option><option value="glow">发光</option><option value="dropShadow">投影</option><option value="hsl">色相/饱和度</option>';
    addSel.onchange = () => {
      if (!addSel.value) return;
      this.app.history.pushBefore(this.app.project, '添加效果');
      layer.effects.push(makeEffect(addSel.value));
      this.render(); this.app.renderNow(false);
    };
    const eg = this._mkGroup('效果堆栈 (可调序)', addSel);
    (layer.effects || []).forEach((fx, idx) => {
      const c = document.createElement('div'); c.className = 'sub-card';
      const head = document.createElement('div'); head.className = 'sub-card-head';
      const chk = document.createElement('input'); chk.type = 'checkbox'; chk.checked = fx.enabled !== false;
      chk.onchange = () => { this.app.history.pushBefore(this.app.project, '切换效果'); fx.enabled = chk.checked; this.app.renderNow(false); };
      const btns = document.createElement('div'); btns.style.cssText = 'display:flex;gap:2px';
      const up = document.createElement('button'); up.className = 'mini-btn'; up.textContent = '↑'; up.disabled = idx === 0;
      up.onclick = () => { this.app.history.pushBefore(this.app.project, '上移效果'); [layer.effects[idx - 1], layer.effects[idx]] = [layer.effects[idx], layer.effects[idx - 1]]; this.render(); this.app.renderNow(false); };
      const dn = document.createElement('button'); dn.className = 'mini-btn'; dn.textContent = '↓'; dn.disabled = idx === layer.effects.length - 1;
      dn.onclick = () => { this.app.history.pushBefore(this.app.project, '下移效果'); [layer.effects[idx + 1], layer.effects[idx]] = [layer.effects[idx], layer.effects[idx + 1]]; this.render(); this.app.renderNow(false); };
      const del = document.createElement('button'); del.className = 'mini-btn danger'; del.textContent = '删';
      del.onclick = () => { this.app.history.pushBefore(this.app.project, '删除效果'); layer.effects.splice(idx, 1); this.render(); this.app.renderNow(false); };
      btns.append(up, dn, del);
      const t = document.createElement('span'); t.style.cssText = 'display:flex;align-items:center;gap:4px';
      t.append(chk, document.createTextNode(fx.name));
      head.append(t, btns);
      c.appendChild(head);
      for (const pk of Object.keys(fx.params || {})) {
        const lbls = { radius: '半径', threshold: '阈值', intensity: '强度', colorTint: '色调', color: '颜色', opacity: '不透明%', offsetX: 'X偏移', offsetY: 'Y偏移', blur: '模糊', hue: '色相°', saturation: '饱和度', lightness: '亮度' };
        const pr = this._mkAnimPropRow(comp, layer, lbls[pk] || pk, `effects.${idx}.params.${pk}`);
        if (pr) c.appendChild(pr);
      }
      eg.body.appendChild(c);
    });
    this.body.appendChild(eg.el);
  }
}

function mkSimpleRow(label, controlEl) {
  const r = document.createElement('div');
  r.className = 'prop-row';
  const l = document.createElement('span');
  l.className = 'prop-lbl';
  l.textContent = label;
  const c = document.createElement('div');
  c.className = 'prop-controls';
  c.appendChild(controlEl);
  r.append(l, c);
  return r;
}

function formatNum(v) {
  if (!Number.isFinite(v)) return '0';
  return Math.abs(v) >= 100 ? v.toFixed(1).replace(/\.0$/, '') : v.toFixed(2).replace(/\.?0+$/, '');
}
