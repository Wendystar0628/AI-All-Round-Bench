import { LAYER_TYPE_COLORS, LAYER_TYPE_LABELS } from '../model/schema.js';
import { BUNDLED_FONTS, getFontCoverageInfo } from '../geom/font.js';

const ADD_TYPES = [
  'shape', 'text', 'solid3d', 'particle',
  'null', 'adjustment', 'precomp', 'field',
  'camera', 'light', 'audio',
];

export function renderProjectPanel(ctx) {
  const { project, comp, actions } = ctx;

  // 1. Comps list
  const compList = document.getElementById('comp-list');
  compList.innerHTML = '';
  for (const c of project.comps) {
    const el = document.createElement('div');
    el.className = `comp-item${c.id === comp.id ? ' active' : ''}`;
    const nameSpan = document.createElement('span');
    nameSpan.textContent = c.name;
    nameSpan.style.cssText = 'flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap';
    nameSpan.ondblclick = (e) => {
      e.stopPropagation();
      const next = prompt('重命名合成：', c.name);
      if (next && next.trim()) actions.renameComp(c.id, next.trim());
    };
    const meta = document.createElement('span');
    meta.className = 'comp-item-meta';
    meta.textContent = `${c.width}×${c.height} · ${c.duration}s`;
    el.append(nameSpan, meta);
    if (project.comps.length > 1) {
      const del = document.createElement('button');
      del.className = 'tl-flag';
      del.textContent = '×';
      del.title = '删除合成';
      del.onclick = (e) => { e.stopPropagation(); actions.deleteComp(c.id); };
      el.appendChild(del);
    }
    el.onclick = () => actions.setActiveComp(c.id);
    compList.appendChild(el);
  }

  // 2. Add Layer Grid
  const grid = document.getElementById('layer-add-grid');
  grid.innerHTML = '';
  for (const type of ADD_TYPES) {
    const btn = document.createElement('button');
    btn.className = 'add-layer-btn';
    btn.innerHTML = `<span class="dot" style="background:${LAYER_TYPE_COLORS[type] || '#94a3b8'}"></span><span>${LAYER_TYPE_LABELS[type]}</span>`;
    btn.onclick = () => actions.addLayer(type);
    grid.appendChild(btn);
  }

  // 3. Comp Settings box
  const box = document.getElementById('comp-settings-box');
  box.innerHTML = '';
  const mkRow = (label, el) => {
    const r = document.createElement('div');
    r.className = 'prop-row';
    const l = document.createElement('span');
    l.className = 'prop-lbl';
    l.style.width = '58px';
    l.style.minWidth = '58px';
    l.textContent = label;
    const c = document.createElement('div');
    c.className = 'prop-controls';
    c.appendChild(el);
    r.append(l, c);
    return r;
  };
  const mkNum = (val, min, max, step, onChange) => {
    const i = document.createElement('input');
    i.type = 'number';
    i.className = 'num-inp';
    i.value = val;
    if (min !== undefined) i.min = min;
    if (max !== undefined) i.max = max;
    if (step !== undefined) i.step = step;
    i.onchange = () => {
      const v = parseFloat(i.value);
      if (Number.isFinite(v)) onChange(v);
    };
    return i;
  };

  const sizeWrap = document.createElement('div');
  sizeWrap.style.cssText = 'display:flex;gap:3px;width:100%';
  sizeWrap.append(
    mkNum(comp.width, 160, 3840, 10, (v) => actions.updateCompProp('width', Math.round(v))),
    mkNum(comp.height, 160, 2160, 10, (v) => actions.updateCompProp('height', Math.round(v)))
  );
  box.appendChild(mkRow('尺寸', sizeWrap));

  const fpsDur = document.createElement('div');
  fpsDur.style.cssText = 'display:flex;gap:3px;width:100%';
  fpsDur.append(
    mkNum(comp.fps, 1, 120, 1, (v) => actions.updateCompProp('fps', Math.max(1, Math.round(v)))),
    mkNum(comp.duration, 1, 300, 0.5, (v) => {
      const nextDur = Math.max(1, v);
      actions.updateCompProp('duration', nextDur, true);
      if (comp.workEnd > nextDur) actions.updateCompProp('workEnd', nextDur, false);
    })
  );
  box.appendChild(mkRow('帧率/秒', fpsDur));

  const bgWrap = document.createElement('div');
  bgWrap.style.cssText = 'display:flex;gap:3px;align-items:center;width:100%';
  const bgCol = document.createElement('input');
  bgCol.type = 'color';
  bgCol.className = 'col-inp';
  bgCol.value = comp.bgColor || '#090c12';
  bgCol.oninput = () => {
    actions.beginUndo?.('修改背景颜色');
    actions.updateCompProp('bgColor', bgCol.value, false);
  };
  bgCol.onchange = () => {
    actions.beginUndo?.('修改背景颜色');
    actions.updateCompProp('bgColor', bgCol.value, false);
    actions.commitUndo?.();
  };
  bgWrap.append(bgCol, mkNum(Math.round((comp.bgAlpha ?? 1) * 100), 0, 100, 5, (v) => actions.updateCompProp('bgAlpha', Math.max(0, Math.min(1, v / 100)))));
  box.appendChild(mkRow('背景/α%', bgWrap));

  const envSel = document.createElement('select');
  envSel.className = 'sel-inp';
  [['forge', '锻造工坊'], ['studio', '影棚柔光'], ['sunset', '暖阳暮色'], ['cool', '冷调金属']].forEach(([val, lbl]) => {
    const o = document.createElement('option');
    o.value = val; o.textContent = lbl;
    if ((comp.envPreset || 'forge') === val) o.selected = true;
    envSel.appendChild(o);
  });
  envSel.onchange = () => actions.updateCompProp('envPreset', envSel.value);
  box.appendChild(mkRow('环境反射', envSel));

  const mbWrap = document.createElement('div');
  mbWrap.style.cssText = 'display:flex;gap:3px;width:100%';
  mbWrap.append(
    mkNum(comp.motionBlur?.shutterAngle ?? 180, 0, 360, 10, (v) => actions.updateCompMB('shutterAngle', v)),
    mkNum(comp.motionBlur?.shutterPhase ?? -90, -180, 180, 10, (v) => actions.updateCompMB('shutterPhase', v))
  );
  box.appendChild(mkRow('快门角/相', mbWrap));

  // 4. Encapsulated Node Groups
  const ngList = document.getElementById('node-group-list');
  ngList.innerHTML = '';
  const groups = project.nodeGroups || [];
  if (groups.length === 0) {
    ngList.innerHTML = '<div style="color:var(--text-2);font-size:10.5px;padding:2px 4px">在节点视图中多选节点并点击「封装节点组」</div>';
  } else {
    for (const grp of groups) {
      const el = document.createElement('div');
      el.className = 'comp-item';
      el.innerHTML = `<span>${escapeHtml(grp.name)}</span><span class="comp-item-meta">点击实例化</span>`;
      el.onclick = () => actions.instantiateNodeGroup(grp.id);
      ngList.appendChild(el);
    }
  }

  // 5. Font Coverage card (explicitly documenting bundled offline fonts & character range!)
  const fBox = document.getElementById('font-info-box');
  fBox.innerHTML = '';
  for (const f of BUNDLED_FONTS) {
    const info = getFontCoverageInfo(f.id);
    const div = document.createElement('div');
    div.className = 'font-entry';
    div.innerHTML = `
      <div class="font-entry-name">${escapeHtml(f.name)}</div>
      <div class="font-entry-cov">${escapeHtml(f.coverageText)}${info.loaded ? ` · 已加载 ${info.glyphCount} 字形` : ' · 加载中…'}</div>
    `;
    fBox.appendChild(div);
  }
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
