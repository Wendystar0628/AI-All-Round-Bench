// ui_core.js — shared UI helpers: prop collection, property panel rows, sections
import { makeProp, setKeyframe, findLayer, BLEND_NAMES } from './model.js';
import { evalProp, makeCtx, keyframeValueAt } from './eval.js';

export const $ = (id) => document.getElementById(id);

export function collectProps(obj, prefix = '', out = []) {
  if (!obj || typeof obj !== 'object') return out;
  if ('v' in obj && ('k' in obj || 'ex' in obj)) { out.push({ path: prefix, prop: obj }); return out; }
  for (const k of Object.keys(obj)) {
    if (k === 'k' || k === 'ex') continue;
    collectProps(obj[k], prefix ? prefix + '.' + k : k, out);
  }
  return out;
}
export function getByPath(obj, path) {
  return path.split('.').reduce((o, k) => o ? o[k] : undefined, obj);
}
export function fmtVal(v) {
  if (Array.isArray(v)) return v.map(x => Math.round(x * 100) / 100).join(', ');
  return String(Math.round((typeof v === 'number' ? v : 0) * 100) / 100);
}
export function parseVal(s, isArr) {
  const parts = s.split(/[,\s]+/).filter(Boolean).map(Number);
  if (isArr) return parts;
  return parts[0] ?? 0;
}
export function icon(t) {
  return { shape: '◻', text: 'T', null: '◎', adjustment: '◐', precomp: '▣', camera: '🎥', light: '☀', geo3d: '⬡', particle: '✦', audio: '🔊' }[t] || '•';
}

export function makePropRow(app, refreshAll) {
  return function propRow(parent, label, prop, layer, path) {
    const row = document.createElement('div');
    row.className = 'kv';
    const sw = document.createElement('div');
    sw.className = 'stopwatch' + ((prop.k && prop.k.length) ? ' on' : '');
    sw.title = '动画开关 (在当前时间创建关键帧)';
    sw.onclick = () => {
      app.undo.push('toggleanim');
      if (prop.k && prop.k.length) prop.k = null;
      else setKeyframe(prop, app.time, Array.isArray(prop.v) ? [...prop.v] : prop.v);
      app.markDirty(); refreshAll();
    };
    row.appendChild(sw);
    const lb = document.createElement('label');
    lb.textContent = label;
    lb.title = path + ' — 点击在图形编辑器中打开';
    lb.style.cursor = 'pointer';
    lb.onclick = () => { app.selProp = { layerId: layer.id, path }; app.sideView = 'graph'; app.ui.refreshSide(); };
    row.appendChild(lb);
    const isArr = Array.isArray(prop.v);
    const inp = document.createElement('input');
    inp.type = 'text';
    inp.className = 'expr';
    inp.value = fmtVal(prop.k && prop.k.length ? keyframeValueAt(prop, app.time) : prop.v);
    inp.onchange = () => {
      app.undo.push('setprop');
      const v = parseVal(inp.value, isArr);
      if (prop.k && prop.k.length) setKeyframe(prop, app.time, v);
      else prop.v = v;
      app.markDirty(); refreshAll();
    };
    row.appendChild(inp);
    const ex = document.createElement('button');
    ex.textContent = 'ƒ';
    ex.title = '表达式';
    if (prop.ex && prop.ex.trim()) ex.className = 'active';
    ex.onclick = () => {
      const v = prompt('表达式 (留空则清除):\n支持 time, value, wiggle(f,a), loopOut("cycle"/"pingpong"), linear(t,a,b,c,d), ease(t,a,b,c,d), valueAtTime(t), thisComp.layer("名").transform.rotation, 分量 [0]/.x 等', prop.ex || '');
      if (v === null) return;
      app.undo.push('expr');
      prop.ex = v;
      app.markDirty(); refreshAll();
    };
    row.appendChild(ex);
    parent.appendChild(row);
    if (prop.ex && prop.ex.trim()) {
      const ctx = makeCtx(app.project, app.activeComp(), layer, app.time);
      evalProp(ctx, prop, app.time);
      const err = [...ctx.errors.values()][0];
      const er = document.createElement('div');
      er.className = 'err';
      er.style.paddingLeft = '110px';
      er.textContent = 'ƒ ' + prop.ex + (err ? '  ⚠ ' + err.msg + (err.cycle ? ' (已退回关键帧值)' : '') : '  ✓');
      parent.appendChild(er);
    }
  };
}

export function sect(parent, name, open = true) {
  const s = document.createElement('div');
  s.className = 'sect';
  s.innerHTML = `<span>${name}</span><span class="tri">${open ? '▾' : '▸'}</span>`;
  const body = document.createElement('div');
  body.className = 'sub';
  body.style.display = open ? '' : 'none';
  s.onclick = () => { body.style.display = body.style.display === 'none' ? '' : 'none'; s.querySelector('.tri').textContent = body.style.display === 'none' ? '▸' : '▾'; };
  parent.appendChild(s);
  parent.appendChild(body);
  return body;
}
