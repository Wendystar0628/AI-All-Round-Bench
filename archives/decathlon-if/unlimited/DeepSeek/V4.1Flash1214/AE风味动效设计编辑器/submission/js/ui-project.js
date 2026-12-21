// 左侧工程面板：合成、空间场、创建工具与内置资源
import { $, esc, icon, TYPE_META } from './dom.js';
import { FONT_NAME, GLYPH_CHARS, SUPPORTED_CHARS } from './font.js';
import { getComp } from './project.js';

export function renderLeftPanel(app) {
  const host = $('#leftPanel');
  if (!host) return;
  const project = app.project, comp = app.comp;
  const comps = project.comps || [];
  const fields = comp.fields || [];
  const compCards = comps.map((c) => {
    const active = c.id === comp.id;
    const layerCount = (c.layers || []).length;
    return `<div class="comp-card ${active ? 'active' : ''}" data-comp-id="${esc(c.id)}">
      <div class="cc-thumb"></div>
      <div class="cc-main">
        <div class="cc-name">${esc(c.name)}</div>
        <div class="cc-meta">${c.width}×${c.height} · ${c.fps}fps · ${c.duration}s · ${layerCount} 层</div>
      </div>
      ${c.isMain ? '<span class="cc-badge">主</span>' : ''}
    </div>`;
  }).join('');

  const fieldRows = fields.map((f) => {
    const active = app.selectedFieldId === f.id;
    const glyph = f.type === 'swirl' ? '旋' : f.type === 'noise' ? '噪' : '距';
    let meta = '';
    try {
      const st = Number(app.evalProp(f.strength, { comp, field: f })) || 0;
      const rad = Number(app.evalProp(f.radius, { comp, field: f })) || 0;
      meta = `r${rad.toFixed(1)} · ${st.toFixed(2)}`;
    } catch (e) { meta = ''; }
    return `<div class="field-row ${active ? 'active' : ''}" data-field-id="${esc(f.id)}">
      <div class="field-glyph">${glyph}</div>
      <div class="field-name">${esc(f.name)}</div>
      <div class="field-meta">${meta}</div>
      ${f.enabled === false ? '<span style="color:#5b6374;font-size:9px">关</span>' : ''}
    </div>`;
  }).join('');

  const tools = [
    ['rect', 'shape', '矩形'], ['ellipse', 'ellipse', '椭圆'], ['pen', 'pen', '钢笔路径'],
    ['text', 'text', '文字'], ['null', 'null', '空对象'], ['adjustment', 'adjustment', '调整层'],
    ['precomp', 'precomp', '预合成'], ['camera', 'camera', '摄像机'], ['light', 'light', '灯光'],
    ['geometry', 'geometry', '三维几何'], ['particles', 'particles', '粒子'], ['audio', 'audio', '音色'],
  ];
  const activeTool = app.tool;
  const toolHtml = tools.map(([k, ic, label]) => {
    const on = (k === 'rect' && activeTool === 'rect') || (k === 'ellipse' && activeTool === 'ellipse') || (k === 'pen' && activeTool === 'pen');
    return `<button class="tool-btn ${on ? 'active' : ''}" data-add="${k}" title="添加${label}">
      <span class="tool-ic">${icon(ic, 17)}</span><span>${label}</span>
    </button>`;
  }).join('');

  host.innerHTML = `
    <div class="panel-section">
      <div class="ps-head">
        <span class="ps-title"><span class="ps-line">—</span> 工程 / PROJECT</span>
        <button class="tiny-btn" data-action="new-comp" title="在当前工程中新建空合成">＋ 合成</button>
        <button class="tiny-btn" data-action="new-empty" title="新建空工程">＋ 工程</button>
      </div>
      <div class="comp-list">${compCards}</div>
    </div>
    <div class="panel-section">
      <div class="ps-head">
        <span class="ps-title"><span class="ps-line" style="color:var(--purple)">—</span> 空间场 / FIELDS <span class="ps-count">${fields.length}</span></span>
      </div>
      <div class="field-list">${fieldRows || '<div class="empty-inline">还没有空间场。空间场同时作用于三维顶点变形与粒子受力。</div>'}</div>
      <div class="add-field-row">
        <button class="tiny-btn" data-add-field="swirl">＋ 旋涡</button>
        <button class="tiny-btn" data-add-field="noise">＋ 噪声</button>
        <button class="tiny-btn" data-add-field="radial">＋ 距离</button>
      </div>
    </div>
    <div class="panel-section">
      <div class="ps-head"><span class="ps-title"><span class="ps-line">—</span> 新建图层 / LAYERS</span></div>
      <div class="tool-grid">${toolHtml}</div>
    </div>
    <div class="panel-section">
      <div class="ps-head"><span class="ps-title"><span class="ps-line" style="color:var(--teal)">—</span> 内置资源 / ASSETS</span></div>
      <div class="asset-list">
        <div class="asset-row">
          <div class="asset-ic" style="font-family:var(--serif)">字</div>
          <div class="asset-info">
            <div class="asset-name">${FONT_NAME} <span class="asset-badge">${GLYPH_CHARS.length} 字</span></div>
            <div class="asset-desc" title="${SUPPORTED_CHARS}">矢量笔画字库 · ${SUPPORTED_CHARS.split('').join(' ')}</div>
          </div>
        </div>
        <div class="asset-row">
          <div class="asset-ic">${icon('audio', 14)}</div>
          <div class="asset-info">
            <div class="asset-name">内置合成音色 <span class="asset-badge">Web Audio</span></div>
            <div class="asset-desc">炉心配乐 / 锻锤音效，随工程实时生成</div>
          </div>
        </div>
        <div class="asset-row">
          <div class="asset-ic">${icon('node', 14)}</div>
          <div class="asset-info">
            <div class="asset-name">程序节点图 <span class="asset-badge">${(comp.nodes?.nodes || []).length} 节点</span></div>
            <div class="asset-desc">${(comp.nodes?.edges || []).length} 条连线 · 几何 / 场 / 标量端口</div>
          </div>
        </div>
        <div class="asset-row">
          <div class="asset-ic" style="font-family:var(--mono);font-size:9px">GL2</div>
          <div class="asset-info">
            <div class="asset-name">WebGL2 渲染管线 <span class="asset-badge">实时</span></div>
            <div class="asset-desc">PBR 材质 · 阴影 · 景深 · 辉光 · 运动模糊</div>
          </div>
        </div>
      </div>
    </div>
    <div class="panel-section">
      <div class="ps-head"><span class="ps-title"><span class="ps-line" style="color:var(--dim)">—</span> 同步取样 / EXPORT</span></div>
      <div class="hint-line">逐帧接口已就绪：<b>window.videoExport</b>，支持 <b>demo</b> 片段、3fps 预览与 60fps 导出。</div>
    </div>
  `;
}

export function bindLeftPanel(app) {
  const host = $('#leftPanel');
  if (!host) return;
  host.addEventListener('click', (e) => {
    const compEl = e.target.closest('[data-comp-id]');
    if (compEl) {
      const id = compEl.dataset.compId;
      if (id && id !== app.comp.id) {
        if (app.playing) app.pause(false);
        app.project.activeCompId = id;
        app.selectedLayerIds = []; app.selectedNodeId = null; app.selectedFieldId = null;
        app.selectedKeyObjs.clear(); app.exprEditor = null; app.curveTarget = null; app.pathEditMode = false;
        app.time = 0;
        app.timelineView = { start: 0, end: app.comp.duration };
        app.simCache.clear(); app.uiCtx = null;
        app.resize();
        app.refreshAll();
        app.renderNow();
        app.status(`切换到合成：${app.comp.name}`);
      }
      return;
    }
    const fieldEl = e.target.closest('[data-field-id]');
    if (fieldEl) { app.selectField(fieldEl.dataset.fieldId); return; }
    const addFieldBtn = e.target.closest('[data-add-field]');
    if (addFieldBtn) { app.addField(addFieldBtn.dataset.addField); return; }
    const addBtn = e.target.closest('[data-add]');
    if (addBtn) { app.addTool(addBtn.dataset.add); return; }
    const action = e.target.closest('[data-action]');
    if (action?.dataset.action === 'new-empty') app.newEmptyProject();
    if (action?.dataset.action === 'new-comp') app.addEmptyComp();
    if (e.target.closest('[data-demo-load]')) app.loadDemo();
  });
}
