// 右侧属性面板：图层、空间场、节点、合成设置与多选
import {
  findLayer, toggleStopwatch, setPropAtTime, insertKey, evalKeyedOnly, getPropError, makeProp, cloneVal, collectLayerProps,
} from './anim.js';
import { NODE_DEFS, NODE_GROUPS } from './nodes.js';
import { FONT_NAME, GLYPH_CHARS, SUPPORTED_CHARS, textLayout } from './font.js';
import { shapeDefaults, textDefaults, particlesDefaults, createEmptyComp } from './project.js';
import { uid } from './util.js';
import { fmt, esc, icon, TYPE_META, fmtVec } from './dom.js';
import { clamp, hexToRgb } from './math.js';

const NAME_PATH = { 'transform.anchor': '锚点', 'transform.position': '位置', 'transform.scale': '缩放', 'transform.rotation': '旋转', 'transform.rotationX': 'X 旋转', 'transform.rotationY': 'Y 旋转', 'transform.opacity': '不透明度' };
const BLEND_LABELS = { normal: '正常', add: '相加', screen: '滤色', multiply: '正片叠底', overlay: '叠加' };

// ---------------- path helpers ----------------
function getPath(obj, path) {
  if (!obj) return undefined;
  return path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
}
function setPath(obj, path, value) {
  const parts = path.split('.');
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) cur = cur[parts[i]];
  cur[parts[parts.length - 1]] = value;
}
function resolveOwner(app, ownerType, oid) {
  const comp = app.comp;
  if (ownerType === 'layer') { const layer = findLayer(comp, oid); return layer ? { obj: layer, ownerCtx: { layer, comp }, layer, comp } : null; }
  if (ownerType === 'node') { const node = comp.nodes?.nodes.find((n) => n.id === oid); return node ? { obj: node, ownerCtx: { node, comp }, node, comp } : null; }
  if (ownerType === 'field') { const field = (comp.fields || []).find((f) => f.id === oid); return field ? { obj: field, ownerCtx: { field, comp }, field, comp } : null; }
  if (ownerType === 'comp') return { obj: comp, ownerCtx: { comp }, comp };
  return null;
}
function isProp(v) { return !!(v && typeof v === 'object' && !Array.isArray(v) && 'value' in v && Array.isArray(v.keys)); }
function niceHex(hex) {
  const s = String(hex || '#ffffff').trim();
  if (/^#[0-9a-fA-F]{6}$/.test(s)) return s;
  if (/^#[0-9a-fA-F]{3}$/.test(s)) return '#' + s.slice(1).split('').map((c) => c + c).join('');
  return '#ffffff';
}

// ---------------- prop row ----------------
function propRow(app, ownerType, oid, path, label, opts = {}) {
  const resolved = resolveOwner(app, ownerType, oid);
  if (!resolved) return '';
  const prop = getPath(resolved.obj, path);
  if (!isProp(prop)) return '';
  const ownerKey = `${ownerType}:${oid}:${path}`;
  let val;
  try { val = app.evalProp(prop, resolved.ownerCtx); } catch (e) { val = prop.value; }
  const baseArr = Array.isArray(prop.value);
  let comps = opts.comps ?? (baseArr ? prop.value.length : 1);
  if (!baseArr) comps = 1;
  if (opts.comps) comps = Math.min(comps, opts.comps);
  const keyed = prop.keys && prop.keys.length > 0;
  const exprOn = !!(prop.exprEnabled && prop.expr && prop.expr.trim());
  const open = app.exprEditor && app.exprEditor.ownerType === ownerType && app.exprEditor.oid === oid && app.exprEditor.path === path;
  const tags = comps === 3 ? ['X', 'Y', 'Z'] : comps === 2 ? ['X', 'Y'] : [''];
  const step = opts.step ?? 1;
  const digits = opts.digits ?? 2;
  const unit = opts.unit ? `<span class="nf-unit">${opts.unit}</span>` : '';
  let fields = '';
  for (let i = 0; i < comps; i++) {
    let v = Array.isArray(val) ? val[i] : val;
    if (typeof v !== 'number' || !Number.isFinite(v)) v = 0;
    const minAttr = opts.min !== undefined ? `min="${opts.min}"` : '';
    const maxAttr = opts.max !== undefined ? `max="${opts.max}"` : '';
    fields += `<div class="num-field"><span class="nf-tag">${tags[i]}</span><input type="number" inputmode="decimal" data-comp="${i}" data-digits="${digits}" value="${fmt(v, digits)}" step="${step}" ${minAttr} ${maxAttr}>${i === comps - 1 ? unit : ''}</div>`;
  }
  const curveAttrs = opts.noCurve ? '' : `data-action="select-curve" data-curve-owner="${ownerType}" data-curve-oid="${esc(oid)}" data-curve-path="${esc(path)}" data-curve-label="${esc(label)}"`;
  const curveTitle = opts.noCurve ? '' : ' title="点击设为曲线目标，双击打开曲线视图"';
  let exprHtml = '';
  if (open) {
    const err = getPropError(prop);
    const chips = ['time', 'value', 'wiggle(0.5, 12)', 'loopOut("cycle")', 'loopOut("pingpong")', 'linear(time, 0, 3, 0, 100)', 'ease(time, 0, 1, 0, 100)', 'thisComp.layer("镜头·锻造").transform.rotation', 'thisComp.layer("镜头·锻造").transform.position.valueAtTime(time - 0.5)'];
    exprHtml = `<div class="expr-box">
      <textarea data-expr-text spellcheck="false" placeholder="例如 value + wiggle(1.2, 8)">${esc(prop.expr || '')}</textarea>
      <div class="expr-chips">${chips.map((c) => `<button class="expr-chip" data-action="insert-expr-chip" data-chip="${esc(c)}">${esc(c.length > 28 ? c.slice(0, 26) + '…' : c)}</button>`).join('')}</div>
      <div class="expr-actions">
        <button class="tiny-btn" data-action="apply-expr">应用</button>
        <button class="tiny-btn" data-action="disable-expr">${prop.exprEnabled ? '停用' : '关闭'}</button>
        <span class="expr-status ${err ? 'error' : (exprOn ? 'ok' : '')}" data-expr-status>${err ? esc(err) : (exprOn ? '实时求值中 · 替代/叠加关键帧值' : '表达式未启用，应用后启用')}</span>
      </div>
      <div class="hint-line">可用：time、value、wiggle、loopOut、linear/ease、跨图层引用、valueAtTime。循环引用或错误会显示提示并退回关键帧值。</div>
    </div>`;
  }
  return `<div class="prop-row" data-prop-row data-owner="${ownerType}" data-oid="${esc(oid)}" data-prop-path="${esc(path)}">
    <div class="prop-row-main">
      <span class="prop-label ${keyed ? 'anim' : ''}" ${curveAttrs}${curveTitle}>${esc(label)}${keyed ? '<span class="pl-key">◆</span>' : ''}</span>
      <button class="prop-stopwatch ${keyed ? 'on' : ''}" data-action="toggle-stopwatch" title="${keyed ? '关闭动画（保留当前值）' : '开启关键帧动画'}">${icon('stopwatch', 12)}</button>
      <div class="prop-fields">${fields}</div>
      ${keyed ? `<div class="prop-key-nav"><button data-action="add-key" title="在当前时刻添加 / 更新关键帧">◆+</button></div>` : ''}
      <button class="prop-expr-btn ${exprOn || open ? 'on' : ''}" data-action="toggle-expr" title="表达式">ƒ</button>
    </div>
    ${exprHtml}
  </div>`;
}

// ---------------- plain controls ----------------
function plainAttrs(ownerType, oid, path, extra = '') {
  return `data-plain data-owner="${ownerType}" data-oid="${esc(oid || '')}" data-plain-path="${esc(path)}" ${extra}`;
}
function plainNumber(ownerType, oid, path, value, opts = {}) {
  const digits = opts.digits ?? 2;
  const step = opts.step ?? 1;
  return `<div class="num-field" style="${opts.style || ''}"><span class="nf-tag">${opts.tag || ''}</span><input type="number" inputmode="decimal" ${plainAttrs(ownerType, oid, path, `data-ptype="number" ${opts.index !== undefined ? `data-index="${opts.index}"` : ''}`)} value="${fmt(Number(value) || 0, digits)}" step="${step}" ${opts.min !== undefined ? `min="${opts.min}"` : ''} ${opts.max !== undefined ? `max="${opts.max}"` : ''}>${opts.unit ? `<span class="nf-unit">${opts.unit}</span>` : ''}</div>`;
}
function plainVec(ownerType, oid, path, arr, opts = {}) {
  const a = Array.isArray(arr) ? arr : [arr || 0, arr || 0, arr || 0];
  const n = opts.n ?? Math.min(a.length, 3);
  const tags = n === 3 ? ['X', 'Y', 'Z'] : ['X', 'Y'];
  let html = '';
  for (let i = 0; i < n; i++) {
    html += `<div class="num-field"><span class="nf-tag">${tags[i]}</span><input type="number" inputmode="decimal" ${plainAttrs(ownerType, oid, path, `data-ptype="vec" data-index="${i}"`)} value="${fmt(Number(a[i]) || 0, opts.digits ?? 2)}" step="${opts.step ?? 1}"></div>`;
  }
  return html;
}
function plainSelect(ownerType, oid, path, value, options, opts = {}) {
  const html = options.map(([v, label]) => `<option value="${esc(v)}" ${String(v) === String(value ?? '') ? 'selected' : ''}>${esc(label)}</option>`).join('');
  return `<select class="select-input" ${plainAttrs(ownerType, oid, path, 'data-ptype="string"')}>${html}</select>`;
}
function plainCheck(ownerType, oid, path, checked, label = '') {
  return `<label class="ctrl-check"><input type="checkbox" ${plainAttrs(ownerType, oid, path, 'data-ptype="bool"')} ${checked ? 'checked' : ''}> ${esc(label)}</label>`;
}
function plainColorControl(ownerType, oid, path, value) {
  const hex = niceHex(value);
  return `<div class="color-field"><input type="color" ${plainAttrs(ownerType, oid, path, 'data-ptype="color"')} value="${hex}"><input class="cf-hex" spellcheck="false" ${plainAttrs(ownerType, oid, path, 'data-ptype="color"')} value="${esc(value || hex)}"></div>`;
}
function plainText(ownerType, oid, path, value, opts = {}) {
  const pt = opts.ptype || 'string';
  if (opts.multiline) return `<textarea class="textarea-input" ${plainAttrs(ownerType, oid, path, `data-ptype="${pt}"`)} rows="${opts.rows || 2}">${esc(value ?? '')}</textarea>`;
  return `<input class="text-input" ${plainAttrs(ownerType, oid, path, `data-ptype="${pt}"`)} value="${esc(value ?? '')}" placeholder="${esc(opts.placeholder || '')}">`;
}
function numberRow(app, ownerType, oid, path, label, opts = {}) {
  const resolved = resolveOwner(app, ownerType, oid);
  if (!resolved) return '';
  const v = getPath(resolved.obj, path);
  if (isProp(v)) return propRow(app, ownerType, oid, path, label, opts);
  if (typeof v === 'number') return plainRow(label, plainNumber(ownerType, oid, path, v, opts));
  return '';
}
function plainRow(label, controlHtml, opts = {}) {
  return `<div class="prop-row"><div class="prop-row-main"><span class="prop-label" style="cursor:default">${esc(label)}</span><div class="prop-fields">${controlHtml}</div></div></div>`;
}
function sec(app, key, title, body, note = '') {
  const collapsed = app.collapsedSections.has(key);
  return `<div class="insp-section"><div class="insp-sec-head ${collapsed ? 'collapsed' : ''}" data-action="toggle-section" data-sec="${esc(key)}">
    <span class="sec-arrow">▾</span><span class="sec-title">${title}</span><span class="sec-note">${note}</span>
  </div><div class="insp-sec-body">${body}</div></div>`;
}
function layerOptions(app, filter, selected = '', noneLabel = '（无）') {
  const comp = app.comp;
  let list = comp.layers.filter(filter || (() => true));
  let html = `<option value="">${esc(noneLabel)}</option>`;
  for (const l of list) html += `<option value="${esc(l.id)}" ${l.id === selected ? 'selected' : ''}>${esc(l.name)}</option>`;
  return html;
}
function nodeOptions(app, selected = '') {
  let html = '<option value="">（无）</option>';
  for (const n of app.comp.nodes?.nodes || []) html += `<option value="${esc(n.id)}" ${n.id === selected ? 'selected' : ''}>${esc(n.name)}</option>`;
  return html;
}

// ================= Layer inspector =================
function layerHeader(app, layer) {
  const meta = TYPE_META[layer.type] || TYPE_META.null;
  const inherently3D = ['geometry', 'particles', 'camera', 'light'].includes(layer.type);
  const can3D = ['shape', 'text', 'null'].includes(layer.type);
  return `<div class="insp-head" style="--type-color:${meta.color}">
    <div class="insp-head-top">
      <span class="insp-type-badge">${meta.label}</span>
      <span class="insp-id">${esc(layer.id)}</span>
      <button class="mini-icon-btn" data-action="toggle-layer-enabled" title="${layer.enabled !== false ? '隐藏图层' : '显示图层'}">${icon(layer.enabled !== false ? 'eye' : 'eyeOff', 13)}</button>
      <button class="mini-icon-btn ${layer.locked ? 'active' : ''}" data-action="toggle-layer-locked" title="锁定 / 解锁">${icon(layer.locked ? 'lock' : 'unlock', 13)}</button>
    </div>
    <input class="insp-name-input" data-layer-name value="${esc(layer.name)}" spellcheck="false">
    <div class="insp-quick-row">
      ${inherently3D ? `<span class="insp-pill on">${icon('geometry', 11)} 三维图层</span>` : can3D ? `<button class="insp-pill ${layer.threeD ? 'on' : ''}" data-action="toggle-layer-3d" title="切换三维图层（增加 Z 位置与 X/Y 旋转）">${icon('geometry', 11)} ${layer.threeD ? '三维' : '二维'}</button>` : ''}
      <button class="insp-pill ${layer.motionBlur ? 'on' : ''}" data-action="toggle-layer-mb" title="运动模糊开关（受合成总开关与快门角度控制）">运动模糊</button>
      ${layer.type !== 'camera' && layer.type !== 'light' && layer.type !== 'audio' ? `<button class="insp-pill" data-action="precompose" title="Ctrl+Shift+C 原位预合成">预合成</button>` : ''}
      <button class="insp-pill" data-action="duplicate-layer" title="复制图层">复制</button>
      <button class="insp-pill" data-action="delete-layer" title="删除图层" style="color:#ff9a9a">删除</button>
    </div>
  </div>`;
}

function transformSection(app, layer) {
  const out = [];
  const t = app.time, comp = app.comp;
  const is3D = !!layer.threeD;
  // parent
  const opt = [];
  const descendants = new Set();
  const markDesc = (id) => { for (const l of comp.layers) if (l.parentId === id) { descendants.add(l.id); markDesc(l.id); } };
  markDesc(layer.id);
  let parentOpts = `<option value="">（无父级）</option>`;
  for (const l of comp.layers) {
    if (l.id === layer.id || descendants.has(l.id)) continue;
    parentOpts += `<option value="${esc(l.id)}" ${layer.parentId === l.id ? 'selected' : ''}>${esc(l.name)}</option>`;
  }
  out.push(`<div class="prop-row"><div class="prop-row-main"><span class="prop-label" style="cursor:default">父级</span><div class="prop-fields"><select class="select-input" data-action-select="parent">${parentOpts}</select></div></div></div>`);
  out.push(propRow(app, 'layer', layer.id, 'transform.anchor', '锚点', { comps: is3D ? 3 : 2, step: is3D ? 0.05 : 1, digits: 2 }));
  out.push(propRow(app, 'layer', layer.id, 'transform.position', '位置', { comps: is3D ? 3 : 2, step: is3D ? 0.05 : 1, digits: 2 }));
  if (!is3D && !['camera', 'light', 'audio'].includes(layer.type)) {
    const keys = layer.transform.position.keys || [];
    if (keys.length >= 2) {
      const mode = keys.some((k) => k.spatial === 'corner') ? 'corner' : (keys.some((k) => k.spatial === 'smooth') ? 'smooth' : 'linear');
      out.push(`<div class="inline-row"><span class="field-label">空间路径</span><div class="prop-fields"><div class="seg-group">
        <button class="seg-btn ${mode === 'linear' ? 'active' : ''}" data-action="set-spatial-mode" data-mode="linear" title="直线段：关键帧间匀速直线运动">直线</button>
        <button class="seg-btn ${mode === 'smooth' ? 'active' : ''}" data-action="set-spatial-mode" data-mode="smooth" title="平滑曲线：空间手柄自动平滑连接">曲线</button>
        <button class="seg-btn ${mode === 'corner' ? 'active' : ''}" data-action="set-spatial-mode" data-mode="corner" title="尖角：保持独立空间手柄，可形成拐角">尖角</button>
      </div></div></div>`);
    } else if (layer.transform.position.exprEnabled) {
      out.push('<div class="hint-line">位置由表达式驱动；可在曲线视图查看最终路径速度。</div>');
    }
  }
  out.push(propRow(app, 'layer', layer.id, 'transform.scale', '缩放', { comps: is3D ? 3 : 2, step: 1, unit: '%', digits: 1 }));
  out.push(propRow(app, 'layer', layer.id, 'transform.rotation', '旋转 Z', { step: 1, unit: '°', digits: 2 }));
  if (is3D) {
    out.push(propRow(app, 'layer', layer.id, 'transform.rotationX', '旋转 X', { step: 1, unit: '°', digits: 2 }));
    out.push(propRow(app, 'layer', layer.id, 'transform.rotationY', '旋转 Y', { step: 1, unit: '°', digits: 2 }));
  }
  out.push(propRow(app, 'layer', layer.id, 'transform.opacity', '不透明度', { min: 0, max: 100, step: 1, unit: '%', digits: 1 }));
  return sec(app, 'layer:transform', '变换', out.join(''), is3D ? '3D · 父级不继承不透明度' : '2D · 子级跟随父级变换');
}

function shapeContentSection(app, layer) {
  const comp = app.comp, id = layer.id;
  const shape = layer.shape || {};
  const out = [];
  const kinds = [['rect', '矩形'], ['ellipse', '椭圆'], ['path', '贝塞尔路径']];
  out.push(plainRow('形状类型', plainSelect('layer', id, 'shape.kind', shape.kind, kinds)));
  if (shape.kind === 'path') {
    const n = shape.path?.points?.length || 0;
    out.push(`<div class="inline-row"><span class="hint-line" style="flex:1"><b>路径节点 ${n}</b> · ${shape.path?.closed !== false ? '闭合' : '开放'}</span>
      <button class="tiny-btn ${app.pathEditMode ? 'active' : ''}" data-action="toggle-path-edit" data-layer-id="${esc(id)}">${app.pathEditMode ? '完成节点编辑' : '编辑节点与切线'}</button></div>`);
    out.push(`<div class="inline-row"><span class="field-label">闭合路径</span><div class="prop-fields">${plainCheck('layer', id, 'shape.path.closed', shape.path?.closed !== false, '闭合')}</div></div>`);
  } else {
    out.push(plainRow('尺寸', plainNumber('layer', id, 'shape.width', shape.width, { step: 1, min: 1, digits: 1, tag: 'W', style: 'flex:1' }) + plainNumber('layer', id, 'shape.height', shape.height, { step: 1, min: 1, digits: 1, tag: 'H', style: 'flex:1' })));
    out.push(numberRow(app, 'layer', id, 'shape.radius', '圆角', { min: 0, step: 1 }));
  }
  out.push(plainRow('局部偏移', plainVec('layer', id, 'shape.offset', shape.offset || [0, 0], { n: 2, step: 1 })));
  out.push(`<div class="inline-row"><span class="field-label">填充</span><div class="prop-fields">${plainCheck('layer', id, 'shape.fillEnabled', shape.fillEnabled !== false, '启用')}${plainColorControl('layer', id, 'shape.fill', shape.fill)}</div></div>`);
  out.push(`<div class="inline-row"><span class="field-label">描边</span><div class="prop-fields">${plainCheck('layer', id, 'shape.strokeEnabled', !!shape.strokeEnabled, '启用')}${plainColorControl('layer', id, 'shape.stroke', shape.stroke)}</div></div>`);
  if (shape.strokeEnabled) out.push(numberRow(app, 'layer', id, 'shape.strokeWidth', '描边宽度', { min: 0.1, step: 0.5, unit: 'px' }));
  // ops
  out.push(`<div class="hint-line" style="margin-top:4px"><b>形状运算（按顺序计算，交换顺序结果随之改变）</b></div>`);
  const ops = shape.ops || [];
  if (!ops.length) out.push('<div class="empty-inline">尚未添加形状运算；可叠加修剪、重复器、布尔与形变。</div>');
  ops.forEach((op, i) => {
    const titles = { trim: '修剪路径', repeater: '重复器', boolean: '布尔运算', morph: '路径形变' };
    let body = '';
    if (op.type === 'trim') {
      body += propRow(app, 'layer', id, `shape.ops.${i}.start`, '起点', { min: 0, max: 100, step: 1, unit: '%', digits: 1 });
      body += propRow(app, 'layer', id, `shape.ops.${i}.end`, '终点', { min: 0, max: 100, step: 1, unit: '%', digits: 1 });
      body += propRow(app, 'layer', id, `shape.ops.${i}.offset`, '偏移', { step: 1, unit: '%', digits: 1 });
    } else if (op.type === 'repeater') {
      body += propRow(app, 'layer', id, `shape.ops.${i}.copies`, '份数', { min: 1, max: 96, step: 1, digits: 0 });
      body += propRow(app, 'layer', id, `shape.ops.${i}.offsetX`, '偏移 X', { step: 2, unit: 'px' });
      body += propRow(app, 'layer', id, `shape.ops.${i}.offsetY`, '偏移 Y', { step: 2, unit: 'px' });
      body += propRow(app, 'layer', id, `shape.ops.${i}.rotation`, '旋转', { step: 2, unit: '°' });
      body += propRow(app, 'layer', id, `shape.ops.${i}.scale`, '缩放', { step: 2, unit: '%' });
    } else if (op.type === 'boolean' || op.type === 'morph') {
      const otherShapes = [['', '（选择另一个形状图层）']].concat(comp.layers.filter((l) => l.type === 'shape' && l.id !== id).map((l) => [l.id, l.name]));
      if (op.type === 'boolean') {
        body += plainRow('运算', plainSelect('layer', id, `shape.ops.${i}.mode`, op.mode || 'union', [['union', '并集 A ∪ B'], ['subtract', '差集 A − B'], ['intersect', '交集 A ∩ B']]));
      }
      body += plainRow('操作对象', plainSelect('layer', id, `shape.ops.${i}.layerId`, op.layerId || '', otherShapes));
      if (op.type === 'morph') body += propRow(app, 'layer', id, `shape.ops.${i}.t`, '形变进度', { min: 0, max: 1, step: 0.02, digits: 2 });
      const other = findLayer(comp, op.layerId);
      body += `<div class="hint-line">${other ? `将使用图层「${esc(other.name)}」当前几何并转换到本层坐标。` : '请选择一个形状图层作为运算对象；对任意两个新画形状都有效。'}</div>`;
    }
    out.push(`<div class="sub-card">
      <div class="sub-card-head"><span class="pin-badge">${i + 1}</span><span class="sc-title">${titles[op.type] || op.type}</span>
        ${plainCheck('layer', id, `shape.ops.${i}.enabled`, op.enabled !== false, '')}
        <button class="mini-icon-btn" data-action="move-op" data-op-index="${i}" data-dir="-1" title="上移" ${i === 0 ? 'disabled' : ''}>↑</button>
        <button class="mini-icon-btn" data-action="move-op" data-op-index="${i}" data-dir="1" title="下移" ${i === ops.length - 1 ? 'disabled' : ''}>↓</button>
        <button class="mini-icon-btn" data-action="delete-op" data-op-index="${i}" title="删除">✕</button>
      </div>${body}
    </div>`);
  });
  out.push(`<div class="sub-add-row"><button class="tiny-btn" data-action="add-shape-op" data-op="trim">＋ 修剪</button><button class="tiny-btn" data-action="add-shape-op" data-op="repeater">＋ 重复器</button><button class="tiny-btn" data-action="add-shape-op" data-op="boolean">＋ 布尔</button><button class="tiny-btn" data-action="add-shape-op" data-op="morph">＋ 形变</button></div>`);
  return sec(app, 'layer:content', '形状内容与运算', out.join(''), `${ops.length} 个运算`);
}

function textContentSection(app, layer) {
  const comp = app.comp, id = layer.id;
  const tx = layer.text || {};
  const out = [];
  const content = String(tx.content ?? '');
  let missing = [];
  try {
    const lay = textLayout(content, { size: tx.size || 100, tracking: tx.tracking || 0, lineHeight: tx.lineHeight || 1.1, align: tx.align || 'center', yUp: false });
    missing = lay.missing || [];
  } catch (e) { /* ignore */ }
  out.push(`<div class="prop-row"><div class="prop-row-main" style="align-items:flex-start"><span class="prop-label">文字内容</span><div class="prop-fields" style="flex-direction:column">${plainText('layer', id, 'text.content', content, { multiline: true, rows: 2 })}</div></div></div>`);
  out.push(`<div class="chip-row">${GLYPH_CHARS.map((c) => `<button class="char-chip ${content === c ? 'active' : ''}" data-action="set-text-char" data-char="${esc(c)}" title="切换示例字为「${esc(c)}」">${esc(c)}</button>`).join('')}</div>`);
  out.push(`<div class="hint-line ${missing.length ? 'warn' : ''}"><b>${FONT_NAME}</b>（自制矢量字库，覆盖 20 字，字形轮廓实时转为几何可挤出）${missing.length ? ` · 未覆盖：${missing.join(' ')} 显示为缺字框` : ''}</div>`);
  out.push(plainRow('字号 / 行距', plainNumber('layer', id, 'text.size', tx.size, { step: 2, min: 4, tag: 'S', style: 'flex:1' }) + plainNumber('layer', id, 'text.lineHeight', tx.lineHeight, { step: 0.05, min: 0.6, tag: '行', style: 'flex:.7' })));
  out.push(plainRow('字距 / 对齐', plainNumber('layer', id, 'text.tracking', tx.tracking, { step: 1, tag: '距', style: 'flex:.8' }) + plainSelect('layer', id, 'text.align', tx.align, [['left', '左对齐'], ['center', '居中'], ['right', '右对齐']])));
  out.push(propRow(app, 'layer', id, 'text.writeProgress', '书写进度', { min: 0, max: 100, step: 1, unit: '%', digits: 1 }));
  out.push(`<div class="inline-row"><span class="field-label">填充</span><div class="prop-fields">${plainCheck('layer', id, 'text.fillEnabled', tx.fillEnabled !== false, '启用')}${plainColorControl('layer', id, 'text.fill', tx.fill)}</div></div>`);
  out.push(`<div class="inline-row"><span class="field-label">描边</span><div class="prop-fields">${plainCheck('layer', id, 'text.strokeEnabled', !!tx.strokeEnabled, '启用')}${plainColorControl('layer', id, 'text.stroke', tx.stroke)}</div></div>`);
  if (tx.strokeEnabled) out.push(numberRow(app, 'layer', id, 'text.strokeWidth', '描边宽度', { min: 0.2, step: 0.5, unit: 'px' }));
  // animators
  out.push(`<div class="hint-line" style="margin-top:4px"><b>文字动画器</b> · 按字 / 词 / 行选择范围，字符绕自身中心变化</div>`);
  const anims = tx.animators || [];
  if (!anims.length) out.push('<div class="empty-inline">尚未添加文字动画器。</div>');
  anims.forEach((an, i) => {
    out.push(`<div class="sub-card">
      <div class="sub-card-head"><span class="pin-badge">${i + 1}</span><span class="sc-title">文字动画器</span>
        <button class="mini-icon-btn" data-action="delete-animator" data-index="${i}" title="删除动画器">✕</button>
      </div>
      ${plainRow('选择范围', plainSelect('layer', id, `text.animators.${i}.selector`, an.selector || 'char', [['char', '按字符'], ['word', '按词'], ['line', '按行']]))}
      ${propRow(app, 'layer', id, `text.animators.${i}.start`, '起点', { min: 0, max: 100, step: 1, unit: '%', digits: 1 })}
      ${propRow(app, 'layer', id, `text.animators.${i}.end`, '终点', { min: 0, max: 100, step: 1, unit: '%', digits: 1 })}
      ${propRow(app, 'layer', id, `text.animators.${i}.offset`, '偏移', { step: 1, unit: '%', digits: 1 })}
      ${propRow(app, 'layer', id, `text.animators.${i}.softness`, '软边', { min: 0, max: 100, step: 1, unit: '%', digits: 1 })}
      ${propRow(app, 'layer', id, `text.animators.${i}.position`, '位移', { comps: 2, step: 2, unit: 'px' })}
      ${propRow(app, 'layer', id, `text.animators.${i}.rotation`, '旋转', { step: 2, unit: '°' })}
      ${propRow(app, 'layer', id, `text.animators.${i}.scale`, '缩放', { step: 2, unit: '%', digits: 1 })}
      ${propRow(app, 'layer', id, `text.animators.${i}.opacity`, '不透明度', { min: 0, max: 100, step: 1, unit: '%', digits: 1 })}
    </div>`);
  });
  out.push(`<div class="sub-add-row"><button class="tiny-btn" data-action="add-animator">＋ 添加文字动画器</button><button class="tiny-btn" data-action="text-to-geometry">转为三维字块</button></div>`);
  return sec(app, 'layer:text', '文字内容与动画器', out.join(''), `${Array.from(content).length} 字符`);
}

function geometryContentSection(app, layer) {
  const comp = app.comp, id = layer.id;
  const out = [];
  const node = comp.nodes?.nodes.find((n) => n.id === layer.nodeId);
  out.push(`<div class="inline-row"><span class="hint-line" style="flex:1">节点输出：<b>${esc(node?.name || '（未绑定）')}</b> · 挤出 / 倒角 / 弯曲 / 扭转由节点图控制</span><button class="tiny-btn" data-action="goto-node" data-node-id="${esc(layer.nodeId || '')}">节点图</button></div>`);
  const m = layer.material || {};
  out.push(`<div class="inline-row"><span class="field-label">基础色</span><div class="prop-fields">${plainColorControl('layer', id, 'material.baseColor', m.baseColor)}</div></div>`);
  out.push(propRow(app, 'layer', id, 'material.metallic', '金属度', { min: 0, max: 1, step: 0.02, digits: 2 }));
  out.push(propRow(app, 'layer', id, 'material.roughness', '粗糙度', { min: 0.02, max: 1, step: 0.02, digits: 2 }));
  out.push(`<div class="inline-row"><span class="field-label">自发光色</span><div class="prop-fields">${plainColorControl('layer', id, 'material.emissiveColor', m.emissiveColor)}</div></div>`);
  out.push(propRow(app, 'layer', id, 'material.emissiveIntensity', '自发光强度', { min: 0, step: 0.1, digits: 2 }));
  out.push(propRow(app, 'layer', id, 'material.opacity', '材质不透明度', { min: 0, max: 100, step: 1, unit: '%', digits: 1 }));
  out.push(`<div class="inline-row"><span class="field-label">锻台网格</span><div class="prop-fields">${plainCheck('layer', id, 'material.grid', !!m.grid, '启用网格材质')}</div></div>`);
  if (m.grid) {
    out.push(`<div class="inline-row"><span class="field-label">网格颜色</span><div class="prop-fields">${plainColorControl('layer', id, 'material.gridColor', m.gridColor)}</div></div>`);
    out.push(propRow(app, 'layer', id, 'material.gridGlow', '网格辉光', { min: 0, max: 2, step: 0.02, digits: 2 }));
  }
  out.push(`<div class="inline-row"><span class="field-label">投影 / 接收</span><div class="prop-fields">${plainCheck('layer', id, 'material.castShadow', m.castShadow !== false, '投射阴影')}${plainCheck('layer', id, 'material.receiveShadow', m.receiveShadow !== false, '接收阴影')}</div></div>`);
  // pins
  out.push(`<div class="hint-line" style="margin-top:4px"><b>三维图钉</b> · 权重平滑融合，多个图钉共同作用不撕裂；可直接在画布拖动图钉</div>`);
  const pins = layer.pins || [];
  if (!pins.length) out.push('<div class="empty-inline">暂无图钉；添加后可在画布上拖动中心。</div>');
  pins.forEach((pin, i) => {
    out.push(`<div class="sub-card">
      <div class="sub-card-head"><span class="pin-badge">图钉 ${i + 1}</span><span class="sc-title"><input data-plain ${plainAttrs('layer', id, `pins.${i}.name`, 'data-ptype="string"').replace('data-plain ', '')} value="${esc(pin.name || '')}"></span>
        ${plainCheck('layer', id, `pins.${i}.enabled`, pin.enabled !== false, '')}
        <button class="mini-icon-btn" data-action="delete-pin" data-index="${i}" title="删除图钉">✕</button>
      </div>
      ${propRow(app, 'layer', id, `pins.${i}.position`, '位置', { comps: 3, step: 0.05, digits: 2 })}
      ${propRow(app, 'layer', id, `pins.${i}.radius`, '半径', { min: 0.05, step: 0.05, digits: 2 })}
      ${propRow(app, 'layer', id, `pins.${i}.rotation`, '旋转', { step: 1, unit: '°', digits: 1 })}
      ${propRow(app, 'layer', id, `pins.${i}.scale`, '缩放', { step: 0.02, min: 0.2, max: 3, digits: 2 })}
      ${propRow(app, 'layer', id, `pins.${i}.offset`, '偏移', { comps: 3, step: 0.02, digits: 2 })}
      ${propRow(app, 'layer', id, `pins.${i}.strength`, '强度', { min: 0, max: 2, step: 0.05, digits: 2 })}
    </div>`);
  });
  out.push(`<div class="sub-add-row"><button class="tiny-btn" data-action="add-pin">＋ 添加图钉</button><button class="tiny-btn" data-action="add-field" data-field-type="radial">＋ 距离场</button></div>`);
  return sec(app, 'layer:geometry', '材质、阴影与图钉', out.join(''), `${pins.length} 个图钉`);
}

function cameraContentSection(app, layer) {
  const id = layer.id, cam = layer.camera || {};
  const out = [];
  out.push(propRow(app, 'layer', id, 'camera.fov', '视角', { min: 5, max: 130, step: 0.5, unit: '°', digits: 1 }));
  out.push(propRow(app, 'layer', id, 'camera.target', '目标点', { comps: 3, step: 0.05, digits: 2 }));
  out.push(propRow(app, 'layer', id, 'camera.focusDistance', '对焦距离', { min: 0.1, step: 0.1, digits: 2 }));
  out.push(propRow(app, 'layer', id, 'camera.aperture', '光圈', { min: 0, step: 0.002, digits: 3 }));
  out.push(`<div class="inline-row"><span class="field-label">近 / 远裁剪</span><div class="prop-fields">${plainNumber('layer', id, 'camera.near', cam.near, { step: 0.05, min: 0.01, digits: 2 })}${plainNumber('layer', id, 'camera.far', cam.far, { step: 5, min: 1, digits: 1 })}</div></div>`);
  out.push(`<div class="inline-row"><span class="field-label">景深</span><div class="prop-fields">${plainCheck('layer', id, 'camera.dofEnabled', cam.dofEnabled !== false, '启用景深（按可见表面实际深度）')}</div></div>`);
  out.push('<div class="hint-line">位置与父级在「变换」中设置；对焦距离、光圈、视角、目标点均可打关键帧与表达式。拖动镜头图标或在属性中修改。</div>');
  return sec(app, 'layer:camera', '摄像机与景深', out.join(''), `${fmt(cam.fov ? app.evalProp(cam.fov, { layer, comp: app.comp }) : 34, 1)}°`);
}

function lightContentSection(app, layer) {
  const id = layer.id, L = layer.light || {};
  const out = [];
  out.push(plainRow('灯光类型', plainSelect('layer', id, 'light.kind', L.kind || 'point', [['point', '点光源'], ['directional', '平行光']])));
  out.push(`<div class="inline-row"><span class="field-label">颜色</span><div class="prop-fields">${plainColorControl('layer', id, 'light.color', L.color)}</div></div>`);
  out.push(propRow(app, 'layer', id, 'light.intensity', '强度', { min: 0, step: 0.1, digits: 2 }));
  if (L.kind === 'directional') out.push(propRow(app, 'layer', id, 'light.direction', '照射方向', { comps: 3, step: 0.05, digits: 2 }));
  out.push(plainRow('范围半径', plainNumber('layer', id, 'light.radius', L.radius, { step: 1, min: 1, digits: 1 })));
  out.push(`<div class="inline-row"><span class="field-label">阴影</span><div class="prop-fields">${plainCheck('layer', id, 'light.castsShadow', !!L.castsShadow, '投射阴影（平行光）')}${plainNumber('layer', id, 'light.shadowStrength', L.shadowStrength ?? 0.7, { step: 0.05, min: 0, max: 1, digits: 2 })}</div></div>`);
  out.push('<div class="hint-line">平行光提供真实深度阴影贴图；点光源以距离衰减照亮金属。灯光位置可在变换中设置并设父级 / 动画。</div>');
  return sec(app, 'layer:light', '灯光参数', out.join(''), L.kind === 'directional' ? '平行光' : '点光源');
}

function emitterCard(app, layer, i, em, count) {
  const id = layer.id, base = `particles.emitters.${i}`;
  const isEvents = em.kind === 'events';
  let body = '';
  body += plainRow('名称 / 类型', plainText('layer', id, `${base}.name`, em.name || '') + plainSelect('layer', id, `${base}.kind`, em.kind || 'continuous', [['continuous', '连续发射'], ['events', '事件爆发']]));
  body += plainRow('源节点 / 源图层', plainSelect('layer', id, `${base}.sourceNodeId`, em.sourceNodeId || '', [['', '（点发射）']].concat((app.comp.nodes?.nodes || []).map((n) => [n.id, n.name]))) + plainSelect('layer', id, `${base}.sourceLayerId`, em.sourceLayerId || '', [['', '（无变换）']].concat(app.comp.layers.filter((l) => ['geometry', 'shape', 'text'].includes(l.type)).map((l) => [l.id, l.name]))));
  if (!isEvents) {
    body += plainRow('发射率 / 起止', plainNumber('layer', id, `${base}.rate`, em.rate, { step: 1, min: 0, tag: '率' }) + plainNumber('layer', id, `${base}.start`, em.start, { step: 0.1, tag: '始' }) + plainNumber('layer', id, `${base}.end`, em.end, { step: 0.1, tag: '止' }));
  }
  body += plainRow('寿命 / 速度', plainVec('layer', id, `${base}.life`, em.life, { n: 2, step: 0.05, digits: 2 }) + plainVec('layer', id, `${base}.speed`, em.speed, { n: 2, step: 0.1, digits: 2 }));
  body += plainRow('发射方向', plainVec('layer', id, `${base}.direction`, em.direction || [0, 1, 0], { n: 3, step: 0.05, digits: 2 }));
  body += plainRow('扩散 / 重力比', plainNumber('layer', id, `${base}.spread`, em.spread, { step: 0.05, min: 0, tag: '散' }) + plainNumber('layer', id, `${base}.gravityScale`, em.gravityScale, { step: 0.05, tag: '重' }) + plainNumber('layer', id, `${base}.dragScale`, em.dragScale, { step: 0.05, tag: '阻' }));
  body += plainRow('锚点 / 半径', plainVec('layer', id, `${base}.anchorPoint`, em.anchorPoint || [0, 0, 0], { n: 3, step: 0.05 }) + plainNumber('layer', id, `${base}.nearRadius`, em.nearRadius, { step: 0.05, min: 0, tag: 'R' }));
  body += plainRow('大小 始/中/末', plainNumber('layer', id, `${base}.sizeStart`, em.sizeStart, { step: 0.005, digits: 3, tag: '始' }) + plainNumber('layer', id, `${base}.sizeMid`, em.sizeMid, { step: 0.005, digits: 3, tag: '中' }) + plainNumber('layer', id, `${base}.sizeEnd`, em.sizeEnd, { step: 0.005, digits: 3, tag: '末' }));
  body += `<div class="inline-row"><span class="field-label">颜色 始/中/末</span><div class="prop-fields">${plainColorControl('layer', id, `${base}.colorStart`, em.colorStart)}${plainColorControl('layer', id, `${base}.colorMid`, em.colorMid)}${plainColorControl('layer', id, `${base}.colorEnd`, em.colorEnd)}</div></div>`;
  body += plainRow('末段不透明度 / 选项', plainNumber('layer', id, `${base}.opacityEnd`, em.opacityEnd ?? 0, { step: 0.05, min: 0, max: 1, tag: 'α', digits: 2 }) + plainCheck('layer', id, `${base}.collisions`, em.collisions !== false, '碰撞') + plainCheck('layer', id, `${base}.trail`, em.trail !== false, '拖尾'));
  if (isEvents) {
    const evs = em.events || [];
    body += `<div class="hint-line"><b>事件爆发</b>（位置取自变形后几何表面，与锤击时刻同步）</div>`;
    evs.forEach((ev, j) => {
      body += `<div class="inline-row"><span class="field-label">事件 ${j + 1}</span><div class="prop-fields">${plainNumber('layer', id, `${base}.events.${j}.t`, ev.t, { step: 0.05, tag: 't', unit: 's' })}${plainNumber('layer', id, `${base}.events.${j}.count`, ev.count, { step: 1, min: 0, tag: '数' })}<button class="mini-icon-btn" data-action="delete-event" data-emitter="${i}" data-index="${j}" title="删除事件">✕</button></div></div>`;
    });
    body += `<button class="tiny-btn" data-action="add-event" data-emitter="${i}">＋ 添加事件（当前时间）</button>`;
  }
  return `<div class="sub-card">
    <div class="sub-card-head"><span class="pin-badge">发射器 ${i + 1}</span><span class="sc-title">${esc(em.name || '')}</span>
      <button class="mini-icon-btn" data-action="delete-emitter" data-index="${i}" title="删除发射器" ${count <= 1 ? 'disabled' : ''}>✕</button>
    </div>${body}
  </div>`;
}

function particlesContentSection(app, layer) {
  const comp = app.comp, id = layer.id, P = layer.particles || {};
  const out = [];
  const cache = app.simCache.get(`${comp.id}:${layer.id}`);
  if (cache?.sim) {
    const s = cache.sim.stats;
    out.push(`<div class="insp-stats">
      <div class="stat-box"><div class="sb-num">${s.emitted}</div><div class="sb-label">发射（含二次 ${s.secondary}）</div></div>
      <div class="stat-box"><div class="sb-num">${s.floorHits + s.meshHits}</div><div class="sb-label">碰撞（网格 ${s.meshHits}）</div></div>
      <div class="stat-box"><div class="sb-num">${s.activePeak}</div><div class="sb-label">同时存活峰值</div></div>
    </div>`);
  }
  out.push(plainRow('随机种子 / 步长', plainNumber('layer', id, 'particles.seed', P.seed, { step: 1, min: 1, tag: '种' }) + plainNumber('layer', id, 'particles.simDt', P.simDt, { step: 0.001, digits: 4, tag: 'dt' })));
  out.push(plainRow('重力', plainVec('layer', id, 'particles.forces.gravity', P.forces?.gravity || [0, -4, 0], { n: 3, step: 0.1 })));
  out.push(plainRow('阻力 / 方向力', plainNumber('layer', id, 'particles.forces.drag', P.forces?.drag, { step: 0.05, min: 0, tag: '阻' }) + plainVec('layer', id, 'particles.forces.directional', P.forces?.directional || [0, 0, 0], { n: 3, step: 0.05 })));
  // attractors / repulsors
  const attrs = P.forces?.attractors || [];
  out.push('<div class="hint-line" style="margin-top:2px"><b>吸引 / 排斥点</b> · 与重力、方向力、空间场叠加生效（强度为负表示排斥）</div>');
  attrs.forEach((at, j) => {
    const base = `particles.forces.attractors.${j}`;
    out.push(plainRow(`吸引点 ${j + 1}`, plainVec('layer', id, `${base}.position`, at.position || [0, 1, 0], { n: 3, step: 0.1 }) + plainNumber('layer', id, `${base}.strength`, at.strength ?? 1, { step: 0.1, tag: '力' }) + plainNumber('layer', id, `${base}.radius`, at.radius ?? 4, { step: 0.25, min: 0.1, tag: 'R' }) + `<button class="mini-icon-btn" data-action="delete-attractor" data-index="${j}" title="删除吸引点">✕</button>`));
  });
  out.push(`<div class="sub-add-row"><button class="tiny-btn" data-action="add-attractor">＋ 添加吸引 / 排斥点</button></div>`);
  // emitters
  out.push(`<div class="hint-line" style="margin-top:4px"><b>发射器</b> · 当前变形后几何表面实时作为发射源；事件爆发与锤击同步</div>`);
  (P.emitters || []).forEach((em, i, arr) => out.push(emitterCard(app, layer, i, em, arr.length)));
  out.push(`<div class="sub-add-row"><button class="tiny-btn" data-action="add-emitter">＋ 添加发射器</button></div>`);
  // collision & trail
  const C = P.collision || {}, T = P.trail || {};
  const colBody = [];
  colBody.push(`<div class="inline-row"><span class="field-label">碰撞</span><div class="prop-fields">${plainCheck('layer', id, 'particles.collision.enabled', C.enabled !== false, '启用碰撞')}${plainCheck('layer', id, 'particles.collision.meshCollision', !!C.meshCollision, '变形网格碰撞')}</div></div>`);
  colBody.push(plainRow('地面高度 / 弹性', plainNumber('layer', id, 'particles.collision.floorY', C.floorY, { step: 0.05, tag: 'Y' }) + plainNumber('layer', id, 'particles.collision.restitution', C.restitution, { step: 0.02, min: 0, max: 1, tag: '弹' }) + plainNumber('layer', id, 'particles.collision.friction', C.friction, { step: 0.02, min: 0, max: 1, tag: '摩' })));
  colBody.push(plainRow('运动地面层', plainSelect('layer', id, 'particles.collision.floorLayerId', C.floorLayerId || '', [['', '（使用固定高度 Y）']].concat(comp.layers.filter((l) => l.type === 'geometry').map((l) => [l.id, l.name])))));
  colBody.push(plainRow('网格节点 / 源层', plainSelect('layer', id, 'particles.collision.meshNodeId', C.meshNodeId || '', [['', '（无）']].concat((comp.nodes?.nodes || []).map((n) => [n.id, n.name]))) + plainSelect('layer', id, 'particles.collision.sourceLayerId', C.sourceLayerId || '', [['', '（无变换）']].concat(comp.layers.filter((l) => l.type === 'geometry').map((l) => [l.id, l.name])))));
  colBody.push(plainRow('碰撞阈值', plainNumber('layer', id, 'particles.collision.meshThreshold', C.meshThreshold, { step: 0.005, digits: 3, min: 0 })));
  colBody.push(`<div class="inline-row"><span class="field-label">二次发射</span><div class="prop-fields">${plainCheck('layer', id, 'particles.collision.secondary', !!C.secondary, '触发')}${plainNumber('layer', id, 'particles.collision.secondaryCount', C.secondaryCount, { step: 1, min: 0, tag: '个' })}${plainNumber('layer', id, 'particles.collision.secondaryLife', C.secondaryLife, { step: 0.02, tag: '寿' })}</div></div>`);
  colBody.push(plainRow('二次概率 / 速度', plainNumber('layer', id, 'particles.collision.secondaryChance', C.secondaryChance ?? 0.62, { step: 0.02, min: 0, max: 1, tag: '概' }) + plainNumber('layer', id, 'particles.collision.secondarySpeed', C.secondarySpeed ?? 0.9, { step: 0.05, min: 0, tag: '速' })));
  out.push(sec(app, 'layer:particles:collision', '碰撞与二次发射', colBody.join(''), C.enabled !== false ? '地面 + 网格' : '关闭'));
  const trBody = [];
  trBody.push(`<div class="inline-row"><span class="field-label">拖尾</span><div class="prop-fields">${plainCheck('layer', id, 'particles.trail.enabled', T.enabled !== false, '启用实际轨迹拖尾')}</div></div>`);
  trBody.push(plainRow('长度 / 宽度 / 消退', plainNumber('layer', id, 'particles.trail.length', T.length, { step: 0.02, min: 0.02, tag: '长' }) + plainNumber('layer', id, 'particles.trail.width', T.width, { step: 0.005, digits: 3, min: 0.002, tag: '宽' }) + plainNumber('layer', id, 'particles.trail.fade', T.fade, { step: 0.02, min: 0, max: 1, tag: '退' })));
  trBody.push(`<div class="inline-row"><span class="field-label">拖尾颜色</span><div class="prop-fields">${plainColorControl('layer', id, 'particles.trail.color', T.color || '#ffb066')}</div></div>`);
  trBody.push('<div class="hint-line">模拟按固定步长从 0 秒确定性烘焙并缓存；擦洗、倒放与重新打开同一时刻结果一致，运动模糊多次取样不会推进模拟。</div>');
  out.push(sec(app, 'layer:particles:trail', '拖尾与确定性', trBody.join(''), T.enabled !== false ? '实际轨迹' : '关闭'));
  return sec(app, 'layer:particles', '粒子与碰撞', out.join(''), `${(P.emitters || []).length} 个发射器`);
}

function precompContentSection(app, layer) {
  const id = layer.id, pc = layer.precomp || {};
  const out = [];
  const compOpts = app.project.comps.filter((c) => c.id !== app.comp.id || true).map((c) => [c.id, c.name + (c.isMain ? '（主）' : '')]);
  out.push(plainRow('引用的合成', plainSelect('layer', id, 'precomp.compId', pc.compId, compOpts)));
  out.push(plainRow('起始时间', plainNumber('layer', id, 'precomp.startTime', pc.startTime ?? 0, { step: 0.1, unit: 's' })));
  out.push(`<div class="inline-row"><span class="field-label">时间重映射</span><div class="prop-fields">${plainCheck('layer', id, 'precomp.timeRemapEnabled', !!pc.timeRemapEnabled, '启用（支持变速 / 倒放 / 定格）')}</div></div>`);
  if (pc.timeRemapEnabled) out.push(propRow(app, 'layer', id, 'precomp.timeRemap', '源时间', { step: 0.1, unit: 's', digits: 3 }));
  out.push(`<div class="inline-row"><span class="field-label">循环</span><div class="prop-fields">${plainCheck('layer', id, 'precomp.loop', !!pc.loop, '在源合成时长内循环')}</div></div>`);
  out.push('<div class="hint-line">同一合成可被多次引用，每次引用拥有独立的起始时间、变换与时间重映射。修改源合成后，所有引用同步更新。</div>');
  return sec(app, 'layer:precomp', '预合成与时间重映射', out.join(''), pc.timeRemapEnabled ? '时间重映射' : '普通引用');
}

function audioContentSection(app, layer) {
  const id = layer.id, A = layer.audio || {};
  const out = [];
  out.push(plainRow('音色类型', plainSelect('layer', id, 'audio.kind', A.kind || 'forgeScore', [['forgeScore', '配乐 · 炉心'], ['forgeSFX', '音效 · 锻锤']])));
  out.push(propRow(app, 'layer', id, 'audio.volume', '音量', { min: 0, max: 100, step: 1, unit: '%', digits: 0 }));
  out.push(plainRow('起始 / 时长', plainNumber('layer', id, 'audio.startTime', A.startTime ?? 0, { step: 0.1, unit: 's' }) + plainNumber('layer', id, 'audio.duration', A.duration ?? 15, { step: 0.5, unit: 's' })));
  if (A.kind === 'forgeSFX') {
    out.push(`<div class="prop-row"><div class="prop-row-main"><span class="prop-label">锤击时刻</span><div class="prop-fields">${plainText('layer', id, 'audio.impactTimes', (A.impactTimes || []).join(', '), { placeholder: '2.0, 4.0, 6.0', ptype: 'csv' })}</div></div></div>`);
    out.push('<div class="hint-line">用逗号分隔秒数。每次锤击会生成金属泛音簇、低频闷响与火星嘶鸣，与画面锤击 / 火花事件对齐。</div>');
  } else {
    out.push(plainRow('速度 / 调性', plainNumber('layer', id, 'audio.tempo', A.tempo ?? 86, { step: 1, min: 40, max: 180, unit: 'bpm' }) + plainText('layer', id, 'audio.key', A.key || 'D', { placeholder: 'D' })));
    out.push('<div class="hint-line">内置合成器：低频氛围、心跳低鼓、金属拨弦与冲击前上升噪声。重音落在锤击时刻，冷却段收束为稀疏泛音。</div>');
  }
  out.push('<div class="hint-line">首次点击或按键后启用声音；画布与音效按同一工程时间同步。导出取样模式下不播放声音、不额外推进时钟。</div>');
  return sec(app, 'layer:audio', '音色合成参数', out.join(''), A.kind === 'forgeSFX' ? '音效' : '配乐');
}

function masksSection(app, layer) {
  const id = layer.id;
  const masks = layer.masks || [];
  const out = [];
  masks.forEach((m, i) => {
    let body = '';
    body += plainRow('类型', plainSelect('layer', id, `masks.${i}.type`, m.type || 'ellipse', [['rect', '矩形'], ['ellipse', '椭圆'], ['path', '自由路径']]));
    body += plainRow('模式', plainSelect('layer', id, `masks.${i}.mode`, m.mode || 'add', [['add', '相加 / 并集'], ['subtract', '相减'], ['intersect', '相交']]) + `<label class="ctrl-check" style="margin-left:5px">${''}</label>`);
    body += `<div class="inline-row"><span class="field-label">反转</span><div class="prop-fields">${plainCheck('layer', id, `masks.${i}.inverted`, !!m.inverted, '反转蒙版')}</div></div>`;
    if (m.type === 'path') {
      const raw = m.path && isProp(m.path) ? m.path.value : m.path;
      const n = Array.isArray(raw) ? raw.length : 0;
      body += `<div class="hint-line"><b>路径点 ${n}</b>${isProp(m.path) ? ' · 路径关键帧已启用' : ''}</div>`;
      body += `<div class="row-btns"><button class="tiny-btn" data-action="mask-key" data-index="${i}">＋ 为路径打关键帧</button><button class="tiny-btn" data-action="mask-reset-shape" data-index="${i}">重置为椭圆路径</button></div>`;
    } else {
      body += propRow(app, 'layer', id, `masks.${i}.position`, '位置', { comps: 2, step: 1, digits: 1 });
      body += propRow(app, 'layer', id, `masks.${i}.size`, '尺寸', { comps: 2, step: 1, digits: 1 });
    }
    body += propRow(app, 'layer', id, `masks.${i}.feather`, '羽化', { min: 0, step: 1, unit: 'px', digits: 1 });
    body += propRow(app, 'layer', id, `masks.${i}.expansion`, '扩展', { step: 1, unit: 'px', digits: 1 });
    out.push(`<div class="sub-card">
      <div class="sub-card-head"><span class="pin-badge">蒙版 ${i + 1}</span><span class="sc-title">${esc(m.name || '')}</span><button class="mini-icon-btn" data-action="delete-mask" data-index="${i}" title="删除蒙版">✕</button></div>
      ${body}
    </div>`);
  });
  if (!masks.length) out.push('<div class="empty-inline">暂无蒙版；多个蒙版支持相加 / 相减 / 相交、反转、羽化与路径动画。</div>');
  out.push(`<div class="sub-add-row"><button class="tiny-btn" data-action="add-mask" data-mask-type="rect">＋ 矩形</button><button class="tiny-btn" data-action="add-mask" data-mask-type="ellipse">＋ 椭圆</button><button class="tiny-btn" data-action="add-mask" data-mask-type="path">＋ 自由路径</button></div>`);
  return sec(app, 'layer:masks', '蒙版', out.join(''), `${masks.length} 个`);
}

const EFFECT_LABELS = { gaussianBlur: '高斯模糊', glow: '辉光', dropShadow: '投影', hsl: '色相 / 饱和度 / 亮度' };
function effectCard(app, layer, i, fx, count) {
  const id = layer.id, base = `effects.${i}`;
  let body = '';
  if (fx.type === 'gaussianBlur') {
    body += propRow(app, 'layer', id, `${base}.radius`, '模糊半径', { min: 0, step: 0.5, unit: 'px', digits: 1 });
  } else if (fx.type === 'glow') {
    body += propRow(app, 'layer', id, `${base}.threshold`, '阈值', { min: 0, max: 1, step: 0.02, digits: 2 });
    body += propRow(app, 'layer', id, `${base}.radius`, '扩散半径', { min: 0.5, step: 0.5, unit: 'px', digits: 1 });
    body += propRow(app, 'layer', id, `${base}.intensity`, '强度', { min: 0, step: 0.02, digits: 2 });
  } else if (fx.type === 'dropShadow') {
    body += propRow(app, 'layer', id, `${base}.opacity`, '不透明度', { min: 0, max: 100, step: 1, unit: '%', digits: 0 });
    body += propRow(app, 'layer', id, `${base}.distance`, '距离', { min: 0, step: 1, unit: 'px', digits: 1 });
    body += propRow(app, 'layer', id, `${base}.direction`, '方向', { step: 1, unit: '°', digits: 0 });
    body += propRow(app, 'layer', id, `${base}.softness`, '柔和', { min: 0, step: 0.5, unit: 'px', digits: 1 });
    body += `<div class="inline-row"><span class="field-label">阴影颜色</span><div class="prop-fields">${plainColorControl('layer', id, `${base}.color`, fx.color || '#000000')}</div></div>`;
  } else if (fx.type === 'hsl') {
    body += propRow(app, 'layer', id, `${base}.hue`, '色相', { step: 1, unit: '°', digits: 1 });
    body += propRow(app, 'layer', id, `${base}.saturation`, '饱和度', { step: 1, unit: '%', digits: 1 });
    body += propRow(app, 'layer', id, `${base}.lightness`, '亮度', { step: 1, unit: '%', digits: 1 });
  }
  return `<div class="sub-card">
    <div class="sub-card-head"><span class="pin-badge">FX</span><span class="sc-title">${EFFECT_LABELS[fx.type] || fx.type}</span>
      ${plainCheck('layer', id, `${base}.enabled`, fx.enabled !== false, '')}
      <button class="mini-icon-btn" data-action="move-effect" data-index="${i}" data-dir="-1" title="上移" ${i === 0 ? 'disabled' : ''}>↑</button>
      <button class="mini-icon-btn" data-action="move-effect" data-index="${i}" data-dir="1" title="下移" ${i === count - 1 ? 'disabled' : ''}>↓</button>
      <button class="mini-icon-btn" data-action="delete-effect" data-index="${i}" title="删除">✕</button>
    </div>${body}
  </div>`;
}
function effectsSection(app, layer) {
  const id = layer.id;
  const fxs = layer.effects || [];
  const out = [];
  fxs.forEach((fx, i) => out.push(effectCard(app, layer, i, fx, fxs.length)));
  if (!fxs.length) out.push('<div class="empty-inline">暂无效果；效果按列表顺序应用，可动画、可排序，辉光与投影可伸出图层边界。</div>');
  out.push(`<div class="sub-add-row">
    <button class="tiny-btn" data-action="add-effect" data-effect="gaussianBlur">＋ 模糊</button>
    <button class="tiny-btn" data-action="add-effect" data-effect="glow">＋ 辉光</button>
    <button class="tiny-btn" data-action="add-effect" data-effect="dropShadow">＋ 投影</button>
    <button class="tiny-btn" data-action="add-effect" data-effect="hsl">＋ 色相</button>
  </div>`);
  return sec(app, 'layer:effects', '效果', out.join(''), `${fxs.filter((f) => f.enabled !== false).length} 个启用`);
}

function compositingSection(app, layer) {
  const comp = app.comp, id = layer.id;
  const out = [];
  out.push(plainRow('混合模式', plainSelect('layer', id, 'blendMode', layer.blendMode || 'normal', Object.entries(BLEND_LABELS))));
  const matte = layer.trackMatte || { layerId: null, type: 'alpha', invert: false };
  const otherLayers = [['', '（无轨道遮罩）']].concat(comp.layers.filter((l) => l.id !== layer.id).map((l) => [l.id, l.name]));
  out.push(plainRow('轨道遮罩', plainSelect('layer', id, 'trackMatte.layerId', matte.layerId || '', otherLayers)));
  out.push(plainRow('遮罩类型 / 反转', plainSelect('layer', id, 'trackMatte.type', matte.type || 'alpha', [['alpha', 'Alpha 遮罩'], ['luma', '亮度遮罩']]) + `<label class="ctrl-check" style="margin-left:4px"><input type="checkbox" data-plain data-owner="layer" data-oid="${esc(id)}" data-plain-path="trackMatte.invert" data-ptype="bool" ${matte.invert ? 'checked' : ''}> 反转</label>`));
  out.push(`<div class="inline-row"><span class="field-label">运动模糊</span><div class="prop-fields">${plainCheck('layer', id, 'motionBlur', !!layer.motionBlur, '启用图层运动模糊')}</div></div>`);
  out.push('<div class="hint-line">轨道遮罩使用上方指定图层的 Alpha 或亮度；混合在预乘 Alpha 空间计算，半透明背景颜色与 Alpha 保持正确。</div>');
  return sec(app, 'layer:compositing', '遮罩、混合与运动模糊', out.join(''), layer.blendMode && layer.blendMode !== 'normal' ? BLEND_LABELS[layer.blendMode] : '正常');
}

function renderLayerInspector(app, layer) {
  const comp = app.comp;
  let html = layerHeader(app, layer);
  html += transformSection(app, layer);
  if (layer.type === 'shape') html += shapeContentSection(app, layer);
  else if (layer.type === 'text') html += textContentSection(app, layer);
  else if (layer.type === 'geometry') html += geometryContentSection(app, layer);
  else if (layer.type === 'camera') html += cameraContentSection(app, layer);
  else if (layer.type === 'light') html += lightContentSection(app, layer);
  else if (layer.type === 'particles') html += particlesContentSection(app, layer);
  else if (layer.type === 'precomp') html += precompContentSection(app, layer);
  else if (layer.type === 'audio') html += audioContentSection(app, layer);
  else if (layer.type === 'adjustment') html += sec(app, 'layer:adjustment', '调整层', '<div class="hint-line">调整层作用于其下方所有图层的合成结果，再通过自身蒙版、不透明度与入出点限制作用范围。请在下方「效果」中添加或调整效果。</div>', '处理下方合成');
  else if (layer.type === 'null') html += sec(app, 'layer:null', '空对象', '<div class="hint-line">空对象不直接渲染，用于父级控制、运动路径与表达式引用。子层会继承位置、旋转与缩放，不继承不透明度。</div>');
  // masks/effects/compositing for 2D-ish layers
  if (!['camera', 'light', 'null', 'audio', 'geometry', 'particles'].includes(layer.type)) {
    if (layer.type !== 'precomp' || true) html += masksSection(app, layer);
    html += effectsSection(app, layer);
  }
  if (!['camera', 'light', 'null', 'audio', 'particles'].includes(layer.type)) html += compositingSection(app, layer);
  return html;
}

// ================= other inspectors =================
function renderCompInspector(app) {
  const comp = app.comp, project = app.project;
  const layerStat = comp.layers.length, fieldStat = (comp.fields || []).length, nodeStat = comp.nodes?.nodes?.length || 0, edgeStat = comp.nodes?.edges?.length || 0;
  let html = `<div class="insp-head" style="--type-color:#ff8a3d">
    <div class="insp-head-top"><span class="insp-type-badge">合成</span><span class="insp-id">${esc(comp.id)}</span></div>
    <input class="insp-name-input" data-comp-name value="${esc(comp.name)}" spellcheck="false">
    <div class="insp-quick-row">
      <button class="insp-pill" data-action="new-empty">新建空工程</button>
      <button class="insp-pill" data-action="load-demo">载入「锻字」示例</button>
    </div>
  </div>`;
  const s1 = [];
  s1.push(plainRow('尺寸', plainNumber('comp', '', 'width', comp.width, { step: 1, min: 64, max: 4096, tag: 'W' }) + plainNumber('comp', '', 'height', comp.height, { step: 1, min: 64, max: 4096, tag: 'H' })));
  s1.push(plainRow('帧率 / 时长', plainNumber('comp', '', 'fps', comp.fps, { step: 1, min: 1, max: 120, tag: 'fps' }) + plainNumber('comp', '', 'duration', comp.duration, { step: 0.5, min: 0.5, max: 600, tag: '秒' })));
  s1.push(plainRow('工作区', plainNumber('comp', '', 'workStart', comp.workStart ?? 0, { step: 0.1, min: 0, tag: '起', unit: 's' }) + plainNumber('comp', '', 'workEnd', comp.workEnd ?? comp.duration, { step: 0.1, min: 0, tag: '止', unit: 's' })));
  s1.push(`<div class="inline-row"><span class="field-label">背景 / 透明</span><div class="prop-fields">${plainColorControl('comp', '', 'background', comp.background || '#07080b')}${plainCheck('comp', '', 'transparent', !!comp.transparent, '透明底')}</div></div>`);
  s1.push('<div class="hint-line">主合成 15 秒示例工作区默认覆盖全段；循环播放请点击播放栏的 ↻ 按钮。</div>');
  html += sec(app, 'comp:settings', '合成设置', s1.join(''), `${comp.width}×${comp.height}`);
  const mb = comp.motionBlur || {};
  const s2 = [];
  s2.push(`<div class="inline-row"><span class="field-label">运动模糊</span><div class="prop-fields">${plainCheck('comp', '', 'motionBlur.enabled', !!mb.enabled, '合成总开关')}</div></div>`);
  s2.push(plainRow('快门角度 / 相位', plainNumber('comp', '', 'motionBlur.shutterAngle', mb.shutterAngle ?? 180, { step: 5, min: 0, max: 720, tag: '°' }) + plainNumber('comp', '', 'motionBlur.phase', mb.phase ?? 0, { step: 5, min: -360, max: 360, tag: '相' })));
  s2.push(plainRow('时间取样次数', plainNumber('comp', '', 'motionBlur.samples', mb.samples ?? 4, { step: 1, min: 1, max: 8, tag: '次' })));
  s2.push('<div class="hint-line">模糊依据快门区间内实际运动多次取样生成；不开启运动模糊的图层与相对画面不动的内容保持清晰。粒子模拟只做时间取样，不重复推进。</div>');
  html += sec(app, 'comp:mb', '运动模糊与取样', s2.join(''), mb.enabled ? `${mb.samples || 4} 次取样` : '关闭');
  const s3 = `<div class="insp-info-grid">
      <span>合成数量</span><b>${project.comps.length}</b><span>当前图层</span><b>${layerStat}</b>
      <span>程序节点 / 连线</span><b>${nodeStat} / ${edgeStat}</b><span>空间场</span><b>${fieldStat}</b>
      <span>工程格式</span><b>forge-motion v1</b><span>渲染管线</span><b>WebGL2</b>
    </div>`;
  html += sec(app, 'comp:info', '工程概览', s3);
  html += sec(app, 'comp:hint', '未选择图层', `<div class="hint-line">点击画布、时间轴或节点图中的对象开始编辑。画布支持直接平移、旋转、缩放、锚点、运动路径、三维轴与图钉操作；多选时显示各层线框。</div>`);
  return html;
}

function renderMultiInspector(app) {
  const layers = app.selectedLayers();
  let html = `<div class="insp-head" style="--type-color:#57c7c2">
    <div class="insp-head-top"><span class="insp-type-badge">多选</span><span class="insp-id">${layers.length} 个图层</span></div>
    <div style="font-size:13px;font-weight:700;color:#f1e7d9;padding:4px 1px 2px">已选择 ${layers.length} 个图层</div>
    <div class="insp-quick-row">
      <button class="insp-pill" data-action="precompose">预合成所选</button>
      <button class="insp-pill" data-action="duplicate-layer">复制</button>
      <button class="insp-pill" data-action="delete-layer" style="color:#ff9a9a">删除</button>
    </div>
  </div>`;
  html += sec(app, 'multi:align', '对齐', `<div class="sub-add-row">
    <button class="tiny-btn" data-action="align" data-align="left">左对齐</button>
    <button class="tiny-btn" data-action="align" data-align="centerX">水平居中</button>
    <button class="tiny-btn" data-action="align" data-align="right">右对齐</button>
    <button class="tiny-btn" data-action="align" data-align="top">顶对齐</button>
    <button class="tiny-btn" data-action="align" data-align="centerY">垂直居中</button>
    <button class="tiny-btn" data-action="align" data-align="bottom">底对齐</button>
  </div><div class="hint-line">对齐以二维图层位置坐标计算；带父级的图层会转换为其父级坐标增量。多选拖拽可整体移动。</div>`);
  html += sec(app, 'multi:list', '所选图层', layers.map((l) => `<div class="inline-row"><span class="tl-layer-ic" style="--type-color:${(TYPE_META[l.type] || TYPE_META.null).color}">${icon((TYPE_META[l.type] || TYPE_META.null).icon, 11)}</span><span style="flex:1;font-size:11px;overflow:hidden;text-overflow:ellipsis">${esc(l.name)}</span><span class="hint-line">${esc(TYPE_META[l.type]?.label || '')}</span></div>`).join(''));
  return html;
}

function renderFieldInspector(app) {
  const comp = app.comp;
  const field = (comp.fields || []).find((f) => f.id === app.selectedFieldId);
  if (!field) return '';
  const id = field.id;
  const labels = { radial: '距离衰减场', noise: '噪声场', swirl: '旋涡场' };
  let html = `<div class="insp-head" style="--type-color:#b48cff">
    <div class="insp-head-top"><span class="insp-type-badge">空间场</span><span class="insp-id">${esc(field.id)}</span>
      <button class="mini-icon-btn" data-action="delete-field" title="删除空间场">${icon('trash', 13)}</button>
    </div>
    <input class="insp-name-input" data-field-name value="${esc(field.name || '')}" spellcheck="false">
    <div class="insp-quick-row"><span class="insp-pill on">${labels[field.type] || field.type}</span><span class="insp-pill">节点变形 + 粒子受力</span></div>
  </div>`;
  const b = [];
  b.push(plainRow('类型', plainSelect('field', id, 'type', field.type, [['swirl', '旋涡'], ['noise', '噪声'], ['radial', '距离衰减']])));
  b.push(`<div class="inline-row"><span class="field-label">启用</span><div class="prop-fields">${plainCheck('field', id, 'enabled', field.enabled !== false, '启用空间场')}</div></div>`);
  b.push(propRow(app, 'field', id, 'position', '场中心', { comps: 3, step: 0.05, digits: 2, noCurve: true }));
  b.push(propRow(app, 'field', id, 'radius', '影响半径', { min: 0.1, step: 0.05, digits: 2, noCurve: true }));
  b.push(propRow(app, 'field', id, 'strength', '强度', { step: 0.02, digits: 2, noCurve: true }));
  b.push(plainRow('衰减曲线 / 频率', plainNumber('field', id, 'falloff', field.falloff, { step: 0.1, min: 0.2, max: 5, tag: '衰减' }) + plainNumber('field', id, 'frequency', field.frequency ?? 1.2, { step: 0.1, min: 0.1, max: 6, tag: '频' })));
  b.push(plainRow('随机种子', plainNumber('field', id, 'seed', field.seed ?? 1, { step: 1, min: 1 })));
  b.push('<div class="hint-line">同一个场同时作用于节点图的三维顶点变形与粒子受力。场中心 / 半径 / 强度支持关键帧与表达式，可直接在画布查看范围圈。</div>');
  html += sec(app, 'field:params', '场参数', b.join(''), labels[field.type] || '');
  return html;
}

function renderNodeInspector(app) {
  const comp = app.comp;
  const node = comp.nodes?.nodes.find((n) => n.id === app.selectedNodeId);
  if (!node) return '';
  const def = NODE_DEFS[node.type];
  if (!def) return '';
  const summary = app._nodeSummaries?.get(node.id);
  const edgesOut = (comp.nodes.edges || []).filter((e) => e.fromNode === node.id);
  const edgesIn = (comp.nodes.edges || []).filter((e) => e.toNode === node.id);
  let html = `<div class="insp-head" style="--type-color:${def.color}">
    <div class="insp-head-top"><span class="insp-type-badge">${esc(def.cat)}节点</span><span class="insp-id">${esc(node.id)}</span>
      <button class="mini-icon-btn" data-action="duplicate-node" title="复制节点">${icon('copy', 13)}</button>
      <button class="mini-icon-btn" data-action="delete-node" title="删除节点">${icon('trash', 13)}</button>
    </div>
    <input class="insp-name-input" data-node-name value="${esc(node.name)}" spellcheck="false">
    <div class="insp-quick-row"><span class="insp-pill on">${esc(def.title)}</span><span class="insp-pill">${edgesIn.length} 输入 / ${edgesOut.length} 输出连线</span></div>
  </div>`;
  const s = [];
  s.push(`<div class="insp-info-grid"><span>节点类型</span><b>${esc(def.title)}</b><span>当前结果</span><b class="node-live-summary">${esc(summary?.err ? summary.err : (summary?.summary || '未连接 / 无结果'))}</b></div>`);
  s.push(`<div class="hint-line">端口类型：${(def.inputs || []).map((p) => `${esc(p.label)}[${p.type}]`).join('、') || '无输入'} → ${(def.outputs || []).map((p) => `${esc(p.label)}[${p.type}]`).join('、')}</div>`);
  html += sec(app, 'node:result', '结果与端口', s.join(''), summary?.err ? '错误' : '实时');
  const pbody = [];
  const params = def.params || [];
  if (!params.length) pbody.push('<div class="empty-inline">此节点没有参数；连接端口即可参与计算。</div>');
  params.forEach((pd) => {
    const path = `params.${pd.key}`;
    const v = node.params?.[pd.key];
    if (pd.type === 'propNumber') {
      if (isProp(v)) pbody.push(propRow(app, 'node', node.id, path, pd.label, { step: pd.step ?? 0.05, min: pd.min, max: pd.max, digits: 3 }));
      else pbody.push(plainRow(pd.label, plainNumber('node', node.id, path, Number(v) || 0, { step: pd.step ?? 0.05, digits: 3 })));
    } else if (pd.type === 'number') {
      pbody.push(plainRow(pd.label, plainNumber('node', node.id, path, Number(v ?? pd.def) || 0, { step: pd.step ?? 1, min: pd.min, max: pd.max, digits: 3 })));
    } else if (pd.type === 'text') {
      pbody.push(`<div class="prop-row"><div class="prop-row-main" style="align-items:flex-start"><span class="prop-label">${esc(pd.label)}</span><div class="prop-fields">${plainText('node', node.id, path, v ?? '', { multiline: false })}</div></div></div>`);
    } else if (pd.type === 'select') {
      pbody.push(plainRow(pd.label, plainSelect('node', node.id, path, v ?? pd.def, pd.options || [])));
    } else if (pd.type === 'color') {
      pbody.push(`<div class="inline-row"><span class="field-label">${esc(pd.label)}</span><div class="prop-fields">${plainColorControl('node', node.id, path, v ?? pd.def)}</div></div>`);
    } else if (pd.type === 'layer') {
      const opts = [['', '（无）']].concat((comp.layers || []).filter((l) => !pd.filter || pd.filter.includes(l.type)).map((l) => [l.id, l.name]));
      pbody.push(plainRow(pd.label, plainSelect('node', node.id, path, v ?? '', opts)));
    } else if (pd.type === 'field') {
      const opts = [['', '（无）']].concat((comp.fields || []).map((f) => [f.id, f.name]));
      pbody.push(plainRow(pd.label, plainSelect('node', node.id, path, v ?? '', opts)));
    }
  });
  html += sec(app, 'node:params', '节点参数', pbody.join(''), params.length ? `${params.length} 项` : '无');
  html += sec(app, 'node:help', '说明', `<div class="hint-line">${node.type === 'extrude' ? '挤出深度与倒角为可动画参数：点击秒表后，在时间轴或曲线视图编辑关键帧；改变输入轮廓后三角化与侧壁自动重建，保留凹部与孔洞。' : node.type === 'deform' ? '变形节点读取当前变形网格，叠加场与图钉；结果可继续同时连接到显示、发射与碰撞使用端。' : '节点参数变化会立即触发下游重新求值；一个输出可分支连接多个使用端，修改源内容后所有分支同步更新。'}</div>`);
  return html;
}

export function renderInspector(app) {
  const rp = document.getElementById('rightPanel');
  if (!rp) return;
  let key = 'comp';
  if (app.selectedNodeId) key = 'node:' + app.selectedNodeId;
  else if (app.selectedFieldId) key = 'field:' + app.selectedFieldId;
  else if (app.selectedLayerIds.length === 1) key = 'layer:' + app.selectedLayerIds[0];
  else if (app.selectedLayerIds.length > 1) key = 'multi:' + app.selectedLayerIds.join(',');
  const changed = app._inspectorKey !== key;
  app._inspectorKey = key;
  const scroll = changed ? 0 : rp.scrollTop;
  let html = '';
  if (app.selectedNodeId) html = renderNodeInspector(app);
  else if (app.selectedFieldId) html = renderFieldInspector(app);
  else if (app.selectedLayerIds.length === 0) html = renderCompInspector(app);
  else if (app.selectedLayerIds.length > 1) html = renderMultiInspector(app);
  else {
    const layer = app.primaryLayer();
    html = layer ? renderLayerInspector(app, layer) : renderCompInspector(app);
  }
  rp.innerHTML = html;
  rp.scrollTop = scroll;
}

export function refreshLiveInspector(app) {
  const rp = document.getElementById('rightPanel');
  if (!rp) return;
  const rows = rp.querySelectorAll('.prop-row[data-owner][data-prop-path]');
  for (const row of rows) {
    const ownerType = row.dataset.owner, oid = row.dataset.oid, path = row.dataset.propPath;
    const resolved = resolveOwner(app, ownerType, oid);
    if (!resolved) continue;
    const prop = getPath(resolved.obj, path);
    if (!isProp(prop)) continue;
    let val;
    try { val = app.evalProp(prop, resolved.ownerCtx); } catch (e) { val = prop.value; }
    const inputs = row.querySelectorAll('.prop-fields input[data-comp]');
    for (const input of inputs) {
      if (document.activeElement === input) continue;
      const ci = Number(input.dataset.comp || 0);
      let v = Array.isArray(val) ? val[ci] : val;
      if (typeof v !== 'number' || !Number.isFinite(v)) v = 0;
      const digits = Number(input.dataset.digits || 2);
      const text = fmt(v, digits);
      if (input.value !== text) input.value = text;
    }
    const status = row.querySelector('[data-expr-status]');
    if (status) {
      const err = getPropError(prop);
      const on = prop.exprEnabled && prop.expr && prop.expr.trim();
      status.textContent = err ? err : (on ? '实时求值中 · 替代/叠加关键帧值' : '表达式未启用，应用后启用');
      status.className = 'expr-status ' + (err ? 'error' : (on ? 'ok' : ''));
    }
  }
}

// ================= event handlers =================
function getPropRowTarget(app, row) {
  if (!row) return null;
  const resolved = resolveOwner(app, row.dataset.owner, row.dataset.oid);
  if (!resolved) return null;
  const path = row.dataset.propPath;
  const prop = getPath(resolved.obj, path);
  if (!isProp(prop)) return null;
  return { ...resolved, prop, path, ownerType: row.dataset.owner, oid: row.dataset.oid };
}

function makeEffect(type) {
  const id = uid('fx');
  if (type === 'gaussianBlur') return { id, type, name: '高斯模糊', enabled: true, radius: makeProp(12) };
  if (type === 'glow') return { id, type, name: '辉光', enabled: true, threshold: makeProp(0.5), radius: makeProp(18), intensity: makeProp(0.7) };
  if (type === 'dropShadow') return { id, type, name: '投影', enabled: true, opacity: makeProp(55), distance: makeProp(14), direction: makeProp(135), softness: makeProp(10), color: '#000000' };
  if (type === 'hsl') return { id, type, name: '色相/饱和度/亮度', enabled: true, hue: makeProp(0), saturation: makeProp(0), lightness: makeProp(0) };
  return null;
}
function makeMask(type) {
  const id = uid('mask');
  const base = { id, name: type === 'rect' ? '矩形蒙版' : type === 'ellipse' ? '椭圆蒙版' : '路径蒙版', type, mode: 'add', inverted: false, feather: makeProp(0), expansion: makeProp(0), position: makeProp([0, 0]), size: makeProp([420, 300]) };
  if (type === 'path') {
    const pts = [];
    for (let i = 0; i < 32; i++) { const a = (i / 32) * Math.PI * 2; pts.push([Math.cos(a) * 190, Math.sin(a) * 140]); }
    base.path = makeProp(pts);
  }
  return base;
}
function makeAnimator() {
  return {
    selector: 'char', start: makeProp(0), end: makeProp(100), offset: makeProp(0), softness: makeProp(8),
    position: makeProp([0, -22]), rotation: makeProp(0), scale: makeProp(100), opacity: makeProp(100),
  };
}
function makeOp(type) {
  const id = uid('op');
  if (type === 'trim') return { id, type, enabled: true, start: makeProp(0), end: makeProp(70), offset: makeProp(0) };
  if (type === 'repeater') return { id, type, enabled: true, copies: makeProp(5), offsetX: makeProp(36), offsetY: makeProp(0), rotation: makeProp(0), scale: makeProp(100) };
  if (type === 'boolean') return { id, type, enabled: true, mode: 'union', layerId: '' };
  if (type === 'morph') return { id, type, enabled: true, layerId: '', t: makeProp(0.5) };
  return null;
}

export function bindInspector(app) {
  const rp = document.getElementById('rightPanel');
  if (!rp) return;

  rp.addEventListener('click', (e) => {
    const actionEl = e.target.closest('[data-action]');
    // expr chip insertion first
    if (actionEl) {
      const action = actionEl.dataset.action;
      const row = actionEl.closest('.prop-row[data-owner][data-prop-path]');
      const target = row ? getPropRowTarget(app, row) : null;
      if (action === 'toggle-section') {
        const secKey = actionEl.dataset.sec;
        if (app.collapsedSections.has(secKey)) app.collapsedSections.delete(secKey); else app.collapsedSections.add(secKey);
        actionEl.classList.toggle('collapsed', app.collapsedSections.has(secKey));
        return;
      }
      if (action === 'insert-expr-chip') {
        const box = actionEl.closest('.expr-box');
        const ta = box?.querySelector('[data-expr-text]');
        if (ta) {
          const chip = actionEl.dataset.chip || '';
          const s = ta.selectionStart ?? ta.value.length, e2 = ta.selectionEnd ?? ta.value.length;
          ta.value = ta.value.slice(0, s) + chip + ta.value.slice(e2);
          ta.focus();
          const pos = s + chip.length;
          ta.setSelectionRange(pos, pos);
        }
        return;
      }
      if (target) {
        if (action === 'toggle-stopwatch') {
          app.commit(() => {
            const cur = app.evalProp(target.prop, target.ownerCtx);
            toggleStopwatch(target.prop, app.time, cur);
          });
          return;
        }
        if (action === 'add-key') {
          app.commit(() => {
            let base = app.evalProp(target.prop, target.ownerCtx);
            try { base = evalKeyedOnly(target.prop, app.time); } catch (err) { /* noop */ }
            insertKey(target.prop, app.time, base);
          });
          return;
        }
        if (action === 'toggle-expr') {
          app.exprEditor = app.exprEditor && app.exprEditor.ownerType === target.ownerType && app.exprEditor.oid === target.oid && app.exprEditor.path === target.path ? null : { ownerType: target.ownerType, oid: target.oid, path: target.path };
          renderInspector(app);
          return;
        }
        if (action === 'apply-expr') {
          const ta = row.querySelector('[data-expr-text]');
          const val = ta ? ta.value : '';
          app.commit(() => {
            target.prop.expr = val;
            target.prop.exprEnabled = true;
          });
          const err = getPropError(target.prop);
          if (err) app.toast('表达式错误：' + err, 'error', 3600);
          else app.toast('表达式已应用', 'ok');
          return;
        }
        if (action === 'disable-expr') {
          app.commit(() => { target.prop.exprEnabled = !target.prop.exprEnabled; });
          return;
        }
        if (action === 'select-curve') {
          if (e.detail === 2) {
            if (row.dataset.owner === 'layer') {
              app.curveTarget = { kind: 'layer', layerId: row.dataset.oid, path: target.path, label: actionEl.dataset.curveLabel, group: '' };
              app.setBottomTab('curve');
            } else if (row.dataset.owner === 'node') {
              app.curveTarget = { kind: 'node', nodeId: row.dataset.oid, paramKey: target.path.replace('params.', ''), label: actionEl.dataset.curveLabel };
              app.setBottomTab('curve');
            }
            return;
          }
          if (row.dataset.owner === 'layer') {
            app.curveTarget = { kind: 'layer', layerId: row.dataset.oid, path: target.path, label: actionEl.dataset.curveLabel, group: '' };
            app._curveCache = null;
            if (app.bottomTab === 'curve') app.renderDock();
            app.toast(`曲线目标：${actionEl.dataset.curveLabel}（双击属性名打开曲线）`);
          } else if (row.dataset.owner === 'node') {
            app.curveTarget = { kind: 'node', nodeId: row.dataset.oid, paramKey: target.path.replace('params.', ''), label: actionEl.dataset.curveLabel };
            app._curveCache = null;
            if (app.bottomTab === 'curve') app.renderDock();
            app.toast(`曲线目标：${actionEl.dataset.curveLabel}（双击属性名打开曲线）`);
          }
          return;
        }
      }
      // non-prop-row actions
      const layer = app.primaryLayer();
      switch (action) {
        case 'toggle-layer-enabled': if (layer) app.setLayerEnabled(layer.id, !(layer.enabled !== false)); return;
        case 'toggle-layer-locked': if (layer) app.setLayerLocked(layer.id, !layer.locked); return;
        case 'toggle-layer-3d': if (layer) { app.commit(() => { layer.threeD = !layer.threeD; }); app.toast(layer.threeD ? '已切换为三维图层' : '已切换为二维图层'); } return;
        case 'toggle-layer-mb': if (layer) app.commit(() => { layer.motionBlur = !layer.motionBlur; }); return;
        case 'duplicate-layer': app.duplicateSelectedLayers(); return;
        case 'delete-layer': app.deleteSelectedLayers(); return;
        case 'precompose': app.precomposeSelection(); return;
        case 'new-empty': app.newEmptyProject(); return;
        case 'load-demo': app.loadDemo(); return;
        case 'delete-field': {
          if (!app.selectedFieldId) return;
          const fid = app.selectedFieldId;
          app.commit(() => {
            app.comp.fields = (app.comp.fields || []).filter((f) => f.id !== fid);
            for (const n of app.comp.nodes?.nodes || []) if (n.type === 'field' && n.params.fieldId === fid) n.params.fieldId = '';
            app.selectedFieldId = null;
          });
          return;
        }
        case 'add-field': {
          const ftype = actionEl.dataset.fieldType || 'radial';
          app.addField(ftype);
          return;
        }
        case 'goto-node': {
          const nid = actionEl.dataset.nodeId;
          if (nid) { app.selectedNodeId = nid; app.selectedLayerIds = []; app.selectedFieldId = null; app.setBottomTab('nodes'); renderInspector(app); app.requestRender(); }
          return;
        }
        case 'duplicate-node': if (layer === null && app.selectedNodeId) { /* handled below via helper */ }
        // node actions
      }
      if (action === 'duplicate-node') { app.duplicateSelectedNode(); return; }
      if (action === 'delete-node') { app.deleteSelectedNode(); return; }
      if (action === 'group-node') { app.groupSelectedNodes(); return; }
      if (action === 'text-to-geometry') {
        if (layer && layer.type === 'text') {
          app.convertTextToGeometry(layer);
        }
        return;
      }
      if (action === 'toggle-path-edit') {
        const l = app.layerById(actionEl.dataset.layerId);
        if (!l) return;
        app.pathEditMode = !app.pathEditMode;
        app._pathSelIdx = 0;
        if (app.pathEditMode) app.toast('路径节点编辑：拖拽方形节点与圆形切线手柄');
        renderInspector(app); drawCanvasOverlay(app);
        return;
      }
      if (action === 'set-text-char') {
        if (!layer || layer.type !== 'text') return;
        const ch = actionEl.dataset.char || '';
        app.commit(() => {
          layer.text.content = ch;
          const guide = app.layerById('layer_text_guide');
          if (guide && layer.id === 'layer_text_fire') guide.text.content = ch;
          if (layer.id === 'layer_text_fire') {
            layer.name = `字·${ch}（书写）`;
            const block = app.layerById('layer_fire');
            if (block) block.name = `字块·${ch}`;
          }
        });
        app.toast(`示例字已切换为「${ch}」；字形、挤出、变形、发射与碰撞同步重建`, 'ok');
        return;
      }
      if (action === 'set-spatial-mode') {
        if (!layer) return;
        const mode = actionEl.dataset.mode;
        app.commit(() => {
          const prop = layer.transform.position;
          prop.spatial = true;
          for (const k of prop.keys || []) {
            k.spatial = mode;
            if (mode === 'linear') { k.sIn = [0, 0]; k.sOut = [0, 0]; }
            if (mode === 'smooth') {
              // 平滑模式：若当前手柄为零，按相邻关键帧自动生成平滑空间手柄
              const idx = prop.keys.indexOf(k);
              const prev = prop.keys[idx - 1], next = prop.keys[idx + 1];
              if ((!k.sOut || (k.sOut[0] === 0 && k.sOut[1] === 0)) && next) {
                k.sOut = [(next.v[0] - k.v[0]) * 0.28, (next.v[1] - k.v[1]) * 0.28];
                k.sIn = [(prev ? prev.v[0] - k.v[0] : k.v[0] - next.v[0]) * 0.28, (prev ? prev.v[1] - k.v[1] : k.v[1] - next.v[1]) * 0.28];
              }
            }
          }
        });
        app.toast(mode === 'linear' ? '空间路径：直线段' : mode === 'smooth' ? '空间路径：平滑曲线' : '空间路径：尖角（独立手柄）');
        return;
      }
      if (action === 'add-pin') { app.addPinToSelectedGeometry(); return; }
      if (action === 'delete-pin') {
        if (!layer) return;
        const idx = Number(actionEl.dataset.index);
        app.commit(() => { layer.pins.splice(idx, 1); });
        return;
      }
      if (action === 'add-animator') {
        if (!layer) return;
        app.commit(() => { layer.text.animators = layer.text.animators || []; layer.text.animators.push(makeAnimator()); });
        return;
      }
      if (action === 'delete-animator') {
        if (!layer) return;
        const idx = Number(actionEl.dataset.index);
        app.commit(() => { layer.text.animators.splice(idx, 1); });
        return;
      }
      if (action === 'add-shape-op') {
        if (!layer) return;
        const op = makeOp(actionEl.dataset.op);
        if (!op) return;
        app.commit(() => { layer.shape.ops = layer.shape.ops || []; layer.shape.ops.push(op); });
        return;
      }
      if (action === 'delete-op' || action === 'move-op') {
        if (!layer) return;
        const idx = Number(actionEl.dataset.opIndex), dir = Number(actionEl.dataset.dir || 0);
        app.commit(() => {
          const ops = layer.shape.ops || [];
          if (action === 'delete-op') ops.splice(idx, 1);
          else { const j = idx + dir; if (j >= 0 && j < ops.length) { const [it] = ops.splice(idx, 1); ops.splice(j, 0, it); } }
        });
        return;
      }
      if (action === 'add-effect') {
        if (!layer) return;
        const fx = makeEffect(actionEl.dataset.effect);
        if (!fx) return;
        app.commit(() => { layer.effects = layer.effects || []; layer.effects.push(fx); });
        return;
      }
      if (action === 'delete-effect' || action === 'move-effect') {
        if (!layer) return;
        const idx = Number(actionEl.dataset.index), dir = Number(actionEl.dataset.dir || 0);
        app.commit(() => {
          const arr = layer.effects || [];
          if (action === 'delete-effect') arr.splice(idx, 1);
          else { const j = idx + dir; if (j >= 0 && j < arr.length) { const [it] = arr.splice(idx, 1); arr.splice(j, 0, it); } }
        });
        return;
      }
      if (action === 'add-mask') {
        if (!layer) return;
        const m = makeMask(actionEl.dataset.maskType || 'ellipse');
        app.commit(() => { layer.masks = layer.masks || []; layer.masks.push(m); });
        return;
      }
      if (action === 'delete-mask') {
        if (!layer) return;
        const idx = Number(actionEl.dataset.index);
        app.commit(() => { layer.masks.splice(idx, 1); });
        return;
      }
      if (action === 'mask-key') {
        if (!layer) return;
        const idx = Number(actionEl.dataset.index);
        app.commit(() => {
          const m = layer.masks[idx];
          if (!isProp(m.path)) m.path = makeProp(Array.isArray(m.path) ? m.path : []);
          const cur = JSON.parse(JSON.stringify(m.path.value || []));
          insertKey(m.path, app.time, cur);
        });
        app.toast('蒙版路径已在当前时刻写入关键帧（可配合属性/脚本编辑各时刻路径）', 'ok');
        return;
      }
      if (action === 'mask-reset-shape') {
        if (!layer) return;
        const idx = Number(actionEl.dataset.index);
        app.commit(() => {
          const m = layer.masks[idx];
          const pts = [];
          for (let i = 0; i < 32; i++) { const a = (i / 32) * Math.PI * 2; pts.push([Math.cos(a) * 190, Math.sin(a) * 140]); }
          m.path = makeProp(pts);
          m.type = 'path';
        });
        return;
      }
      if (action === 'add-emitter') {
        if (!layer) return;
        app.commit(() => {
          const base = particlesDefaults().emitters[0];
          base.id = uid('em'); base.name = '发射器 ' + ((layer.particles.emitters || []).length + 1);
          base.sourceNodeId = layer.particles.emitters?.[0]?.sourceNodeId || '';
          base.sourceLayerId = layer.particles.emitters?.[0]?.sourceLayerId || '';
          base.rate = 20; base.start = 0; base.end = app.comp.duration;
          layer.particles.emitters.push(base);
        });
        return;
      }
      if (action === 'add-attractor') {
        if (!layer) return;
        app.commit(() => {
          layer.particles.forces = layer.particles.forces || { gravity: [0, -4, 0], drag: 0.4, directional: [0, 0, 0], attractors: [] };
          layer.particles.forces.attractors = layer.particles.forces.attractors || [];
          layer.particles.forces.attractors.push({ position: [0, 0.9, 0], strength: 1.2, radius: 3.2 });
        });
        return;
      }
      if (action === 'delete-attractor') {
        if (!layer) return;
        const idx = Number(actionEl.dataset.index);
        app.commit(() => { if (layer.particles.forces?.attractors) layer.particles.forces.attractors.splice(idx, 1); });
        return;
      }
      if (action === 'delete-emitter') {
        if (!layer) return;
        const idx = Number(actionEl.dataset.index);
        if ((layer.particles.emitters || []).length <= 1) return;
        app.commit(() => { layer.particles.emitters.splice(idx, 1); });
        return;
      }
      if (action === 'add-event') {
        if (!layer) return;
        const ei = Number(actionEl.dataset.emitter);
        app.commit(() => {
          const em = layer.particles.emitters[ei];
          em.events = em.events || [];
          em.events.push({ t: Math.round(app.time * 100) / 100, count: 60 });
        });
        return;
      }
      if (action === 'delete-event') {
        if (!layer) return;
        const ei = Number(actionEl.dataset.emitter), j = Number(actionEl.dataset.index);
        app.commit(() => { layer.particles.emitters[ei].events.splice(j, 1); });
        return;
      }
      if (action === 'align') {
        alignSelected(app, actionEl.dataset.align);
        return;
      }
    }
  });

  rp.addEventListener('dblclick', (e) => {
    const lbl = e.target.closest('[data-action="select-curve"]');
    if (!lbl) return;
    const row = lbl.closest('.prop-row[data-owner][data-prop-path]');
    if (!row) return;
    if (row.dataset.owner === 'layer') {
      app.curveTarget = { kind: 'layer', layerId: row.dataset.oid, path: row.dataset.propPath, label: lbl.dataset.curveLabel || row.dataset.propPath, group: '' };
      app.setBottomTab('curve');
    } else if (row.dataset.owner === 'node') {
      app.curveTarget = { kind: 'node', nodeId: row.dataset.oid, paramKey: row.dataset.propPath.replace('params.', ''), label: lbl.dataset.curveLabel || row.dataset.propPath };
      app.setBottomTab('curve');
    }
  });

  rp.addEventListener('change', (e) => {
    const el = e.target;
    if (el.matches('[data-layer-name]')) {
      const layer = app.primaryLayer();
      if (layer) app.renameLayer(layer.id, el.value);
      return;
    }
    if (el.matches('[data-comp-name]')) {
      const v = el.value.trim();
      if (v) app.commit(() => { app.comp.name = v; });
      return;
    }
    if (el.matches('[data-field-name]')) {
      const f = (app.comp.fields || []).find((ff) => ff.id === app.selectedFieldId);
      if (f) app.commit(() => { f.name = el.value.trim() || f.name; });
      return;
    }
    if (el.matches('[data-node-name]')) {
      const n = app.comp.nodes?.nodes.find((nn) => nn.id === app.selectedNodeId);
      if (n) app.commit(() => { n.name = el.value.trim() || n.name; });
      return;
    }
    if (el.matches('[data-action-select="parent"]')) {
      const layer = app.primaryLayer();
      if (layer) app.setParentFor(layer.id, el.value || null);
      return;
    }
    // prop row input
    const propRowEl = el.closest('.prop-row[data-owner][data-prop-path]');
    if (propRowEl && el.matches('.prop-fields input[data-comp]')) {
      const target = getPropRowTarget(app, propRowEl);
      if (!target) return;
      const raw = Number(el.value);
      if (!Number.isFinite(raw)) { refreshLiveInspector(app); return; }
      const ci = Number(el.dataset.comp || 0);
      app.commit(() => {
        let base;
        try { base = target.prop.keys && target.prop.keys.length ? evalKeyedOnly(target.prop, app.time) : cloneVal(target.prop.value); } catch (err) { base = cloneVal(target.prop.value); }
        if (Array.isArray(base)) {
          base = base.slice();
          while (base.length <= ci) base.push(0);
          base[ci] = raw;
        } else base = raw;
        setPropAtTime(target.prop, app.time, base);
      });
      return;
    }
    if (el.matches('[data-plain]')) {
      handlePlainChange(app, el);
      return;
    }
  });

  rp.addEventListener('keydown', (e) => {
    if (e.target.matches('[data-expr-text]') && (e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      const row = e.target.closest('.prop-row');
      const btn = row?.querySelector('[data-action="apply-expr"]');
      btn?.click();
      e.stopPropagation();
      return;
    }
    if (e.target.matches('[data-layer-name],[data-comp-name],[data-field-name],[data-node-name]') && e.key === 'Enter') {
      e.preventDefault();
      e.target.blur();
    }
  });
}

function handlePlainChange(app, el) {
  const ownerType = el.dataset.owner, oid = el.dataset.oid, path = el.dataset.plainPath, ptype = el.dataset.ptype;
  const resolved = resolveOwner(app, ownerType, oid);
  if (!resolved) return;
  const obj = resolved.obj;
  let val;
  if (ptype === 'bool') val = !!el.checked;
  else if (ptype === 'number') {
    val = Number(el.value);
    if (!Number.isFinite(val)) return;
  } else if (ptype === 'vec' || ptype === 'numarray') {
    const idx = Number(el.dataset.index || 0);
    const cur = getPath(obj, path);
    const arr = Array.isArray(cur) ? cur.slice() : [];
    const nval = Number(el.value);
    if (!Number.isFinite(nval)) return;
    while (arr.length <= idx) arr.push(0);
    arr[idx] = nval;
    val = arr;
  } else if (ptype === 'csv') {
    val = String(el.value || '').split(/[,，\s]+/).map((s) => Number(s)).filter((n) => Number.isFinite(n));
  } else {
    val = el.value;
  }
  // prevent NaN for vec
  if (typeof val === 'number' && !Number.isFinite(val)) return;
  const compPaths = ['width', 'height', 'fps', 'duration', 'workStart', 'workEnd'];
  const syncDemoGuide = ownerType === 'layer' && path === 'text.content' && obj && obj.type === 'text' && obj.id === 'layer_text_fire';
  app.commit(() => {
    if (ownerType === 'comp') {
      if (path === 'workStart' || path === 'workEnd') {
        const v = clamp(val, 0, app.comp.duration);
        if (path === 'workStart') app.comp.workStart = clamp(v, 0, (app.comp.workEnd ?? app.comp.duration) - 0.01);
        else app.comp.workEnd = clamp(v, (app.comp.workStart ?? 0) + 0.01, app.comp.duration);
      } else if (path === 'width' || path === 'height') {
        setPath(app.comp, path, clamp(Math.round(val), 64, 4096));
      } else if (path === 'duration') {
        const v = Math.max(0.5, val);
        app.comp.duration = v;
        if ((app.comp.workEnd ?? v) > v) app.comp.workEnd = v;
        if (app.time > v) app.time = v;
        app.timelineView = { start: 0, end: v };
      } else {
        setPath(obj, path, val);
      }
      if ((path === 'width' || path === 'height') && app.comp.layers.length === 0) { /* resize triggered below */ }
    } else if (ownerType === 'layer' && path === 'audio.impactTimes') {
      obj.audio.impactTimes = val.slice().sort((a, b) => a - b);
    } else {
      setPath(obj, path, val);
      if (syncDemoGuide) {
        const tg = app.comp.layers.find((l) => l.id === 'layer_text_guide');
        if (tg && tg.type === 'text') tg.text.content = val;
      }
    }
  });
  if (ownerType === 'comp' && compPaths.includes(path)) {
    app.resize();
    app.timelineView = { start: 0, end: app.comp.duration };
    app.renderAll?.();
    app.refreshAll();
    app.renderNow();
  } else if (ownerType === 'layer' && (path.startsWith('particles.') || path === 'text.content')) {
    app.simCache.clear();
    app.refreshAll();
    app.renderNow();
  }
  // curve cache etc via commit -> refreshAll
}

function alignSelected(app, mode) {
  const layers = app.selectedLayers().filter((l) => !l.threeD && l.type !== 'camera' && l.type !== 'light' && l.type !== 'audio');
  if (layers.length < 2) { app.toast('请选择至少两个二维图层进行对齐', 'warn'); return; }
  app.commit(() => {
    const comp = app.comp, t = app.time;
    const vals = layers.map((l) => ({ layer: l, pos: app.evalProp(l.transform.position, { layer: l, comp }, t).slice() }));
    const xs = vals.map((p) => Number(p.pos[0]) || 0), ys = vals.map((p) => Number(p.pos[1]) || 0);
    let tx = null, ty = null;
    if (mode === 'left') tx = Math.min(...xs); if (mode === 'right') tx = Math.max(...xs); if (mode === 'centerX') tx = xs.reduce((a, b) => a + b, 0) / xs.length;
    if (mode === 'top') ty = Math.min(...ys); if (mode === 'bottom') ty = Math.max(...ys); if (mode === 'centerY') ty = ys.reduce((a, b) => a + b, 0) / ys.length;
    for (const item of vals) {
      const base = item.pos.slice();
      if (tx !== null) base[0] = tx;
      if (ty !== null) base[1] = ty;
      setPropAtTime(item.layer.transform.position, t, base);
    }
  });
  app.toast('已对齐所选图层');
}
function drawCanvasOverlay(app) { app.requestRender(); }
