// Recursive Subsystem Desktop Display Device + Chart Workbench UI (source & projection).
// Renders strictly what the subsystem's kernel.sys, wm.sys, files.sys, player_*.sys, and chart_*.sys submit!

import { icon } from './icons.js';
import { mountPlayerUI } from './player-ui.js';
import { renderChartSvg } from './charts-ui.js';
import { mountEditor, mountTasksManager, mountHelp } from './apps-outer.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fmtBytes = (b) => b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : (b >= 1024 ? (b / 1024).toFixed(1) + ' KB' : Math.round(b || 0) + ' B');

function depthWallpaper(depth) {
  const idx = Math.max(1, Math.min(4, depth));
  return `../../assets/wallpapers/layer-${idx}.png`;
}

// Shared Chart Workbench component (used in BOTH source window AND projection window!)
export function mountChartsUI(container, ctx) {
  const { sysId, windowId } = ctx;
  const attrs = `data-system-id="${sysId}" data-window-id="${windowId}"`;

  container.innerHTML = `
    <div class="charts-root">
      <div class="app-toolbar" style="gap:5px">
        <select class="field-select" data-testid="chart-source" ${attrs} style="min-width:130px" aria-label="源工作簿">
          <option value="">选择工作簿…</option>
        </select>
        <input class="field-input mono" data-testid="chart-range" ${attrs} value="A1:D4" style="width:72px" aria-label="数据区域" title="矩形区域如 A1:D4" />
        <input class="field-input mono" data-testid="chart-label-column" ${attrs} value="A" style="width:36px;text-align:center" aria-label="标签列" title="标签列如 A" />
        <input class="field-input mono" data-testid="chart-series" ${attrs} value="D" style="width:52px;text-align:center" aria-label="数值列" title="数值列如 D 或 B,D" />
        <button class="btn btn-sm btn-primary" data-testid="chart-connect" ${attrs}>连接</button>
        <button class="btn btn-sm" data-testid="chart-disconnect" ${attrs}>断开</button>
        <select class="field-select" data-testid="chart-type" ${attrs} aria-label="图表类型">
          <option value="bar">柱状图</option>
          <option value="line">折线图</option>
        </select>
        <span class="badge badge-muted" data-role="conn-badge" style="margin-left:auto">未连接</span>
      </div>
      <div class="chart-canvas-wrap" data-role="svg-wrap"></div>
      <div class="app-statusbar">
        <span data-role="status">等待连接根系统电子表格</span>
        <span class="mono" data-role="meta">v0</span>
      </div>
    </div>
  `;

  const srcEl = container.querySelector('[data-testid="chart-source"]');
  const rngEl = container.querySelector('[data-testid="chart-range"]');
  const lblEl = container.querySelector('[data-testid="chart-label-column"]');
  const serEl = container.querySelector('[data-testid="chart-series"]');
  const typeEl = container.querySelector('[data-testid="chart-type"]');
  const badgeEl = container.querySelector('[data-role="conn-badge"]');
  const svgWrap = container.querySelector('[data-role="svg-wrap"]');
  const statusEl = container.querySelector('[data-role="status"]');
  const metaEl = container.querySelector('[data-role="meta"]');

  let frozen = false;
  let lastSvgKey = '';

  const parseSeries = () => serEl.value.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean);

  container.querySelector('[data-testid="chart-connect"]').addEventListener('click', () => {
    if (frozen) return;
    const docId = srcEl.value;
    if (!docId) {
      statusEl.textContent = '请先在根系统打开一个电子表格工作簿';
      return;
    }
    const opt = srcEl.options[srcEl.selectedIndex];
    ctx.sendRecv({
      type: 'connect',
      sourceDocId: docId,
      sourceTitle: opt ? opt.textContent : docId,
      range: rngEl.value.trim().toUpperCase() || 'A1:D4',
      labelCol: lblEl.value.trim().toUpperCase() || 'A',
      seriesCols: parseSeries().length ? parseSeries() : ['D'],
    });
  });

  container.querySelector('[data-testid="chart-disconnect"]').addEventListener('click', () => {
    if (!frozen) ctx.sendRecv({ type: 'disconnect' });
  });
  typeEl.addEventListener('change', () => {
    if (!frozen) ctx.sendRender({ type: 'set_chart_type', chartType: typeEl.value });
  });
  [rngEl, lblEl, serEl].forEach((el) => {
    el.addEventListener('keydown', (e) => e.stopPropagation());
    el.addEventListener('change', () => {
      if (!frozen) {
        ctx.sendRecv({
          type: 'config',
          range: rngEl.value.trim().toUpperCase() || 'A1:D4',
          labelCol: lblEl.value.trim().toUpperCase() || 'A',
          seriesCols: parseSeries().length ? parseSeries() : ['D'],
        });
      }
    });
  });

  function update(chartState, openWorkbooks, isFrozen) {
    frozen = Boolean(isFrozen);
    container.querySelectorAll('button, input, select').forEach((el) => { el.disabled = frozen; });

    // Sync workbook list preserving user selection
    const curSel = srcEl.value;
    const books = openWorkbooks || [];
    const wantOpts = ['<option value="">选择工作簿…</option>']
      .concat(books.map((b) => `<option value="${esc(b.docId)}">${esc(b.title)}${b.dirty ? ' •' : ''}</option>`))
      .join('');
    if (srcEl.innerHTML !== wantOpts && document.activeElement !== srcEl) {
      srcEl.innerHTML = wantOpts;
      if (curSel && books.some((b) => b.docId === curSel)) srcEl.value = curSel;
      else if (chartState && chartState.sourceDocId && books.some((b) => b.docId === chartState.sourceDocId)) srcEl.value = chartState.sourceDocId;
      else if (books.length === 1 && !curSel) srcEl.value = books[0].docId;
    }

    if (!chartState) return;
    if (document.activeElement !== rngEl && chartState.range) rngEl.value = chartState.range;
    if (document.activeElement !== lblEl && chartState.labelCol) lblEl.value = chartState.labelCol;
    if (document.activeElement !== serEl && Array.isArray(chartState.seriesCols)) serEl.value = chartState.seriesCols.join(',');
    if (document.activeElement !== typeEl && chartState.chartType) typeEl.value = chartState.chartType;

    const st = chartState.connectionState || 'disconnected';
    const badgeMap = {
      connected: ['已连接 · 实时', 'badge-ok'],
      disconnected: ['已断开', 'badge-muted'],
      source_closed: ['数据源已关闭', 'badge-danger'],
      reconnected_pending: ['已恢复，待重新连接', 'badge-warn'],
    };
    const [bText, bCls] = badgeMap[st] || ['未连接', 'badge-muted'];
    badgeEl.textContent = bText;
    badgeEl.className = `badge ${bCls}`;

    statusEl.textContent = st === 'connected'
      ? `正在订阅 ${chartState.sourceTitle || ''} [${chartState.range}]`
      : (st === 'source_closed' ? '源工作簿已关闭，保留最后接收的数据'
        : (st === 'reconnected_pending' ? '快照已恢复，使用缓存续行；点击“连接”重新订阅' : '保留最后数据，点击“连接”开始实时同步'));
    metaEl.textContent = `v${chartState.version || 0} · 收到 ${chartState.recvCount || 0} 次`;

    // Re-render SVG only when visual signature changes
    const svgKey = JSON.stringify({
      t: chartState.chartType,
      v: chartState.version,
      h: chartState.hoverIndex,
      s: chartState.selectIndex,
      items: chartState.items,
      title: chartState.title,
    });
    if (svgKey !== lastSvgKey) {
      lastSvgKey = svgKey;
      renderChartSvg(svgWrap, chartState, {
        onHover: (idx) => { if (!frozen) ctx.sendRender({ type: 'hover_point', index: idx }); },
        onSelect: (idx) => { if (!frozen) ctx.sendRender({ type: 'select_point', index: idx }); },
      });
    }
  }

  return { update };
}

// Subsystem File Manager View (strictly renders files.sys output!)
function mountSubFiles(container, sysId, winId, env) {
  let curPath = '/';
  let entries = [];
  let selected = new Set();

  container.innerHTML = `
    <div class="app-toolbar">
      <button class="btn btn-sm" data-role="up">↑</button>
      <input class="field-input mono" data-testid="files-path" data-system-id="${sysId}" data-window-id="${winId}" value="/" style="flex:1;min-width:100px" />
      <button class="btn btn-sm" data-testid="files-new-file" data-system-id="${sysId}" data-window-id="${winId}">新建</button>
      <button class="btn btn-sm" data-testid="files-new-folder" data-system-id="${sysId}" data-window-id="${winId}">目录</button>
      <button class="btn btn-sm" data-testid="files-open" data-system-id="${sysId}" data-window-id="${winId}">打开</button>
      <button class="btn btn-sm" data-testid="files-copy" data-system-id="${sysId}" data-window-id="${winId}">复制</button>
      <button class="btn btn-sm" data-testid="files-paste" data-system-id="${sysId}" data-window-id="${winId}">粘贴</button>
      <button class="btn btn-sm" data-role="import" title="从本机导入文件到当前目录">导入</button>
      <button class="btn btn-sm btn-danger" data-role="del">删</button>
    </div>
    <div class="files-layout">
      <div class="files-sidebar" style="width:110px">
        ${[
          ['/', '根目录'],
          ['/Demo', '场景资源'],
          ['/programs', '程序'],
          ['/apps', '应用源码'],
          ['/system', '内核/编译'],
          ['/Documents', '文档'],
          ['/Subsystems', '子系统'],
        ].map(([p, lbl]) => `
          <button class="files-nav-btn" data-testid="files-nav" data-system-id="${sysId}" data-window-id="${winId}" data-file-path="${p}">
            ${icon('folder', 13)}<span>${lbl}</span>
          </button>`).join('')}
      </div>
      <div class="files-main" data-testid="files-list" data-system-id="${sysId}" data-window-id="${winId}" data-drop-sys="${sysId}" data-drop-dir="/">
        <table class="files-table">
          <thead><tr><th data-sort="name">名称</th><th style="width:60px" data-sort="type">类型</th><th style="width:68px" data-sort="size">大小</th></tr></thead>
          <tbody data-role="rows"></tbody>
        </table>
      </div>
    </div>
    <div class="app-statusbar"><span data-role="msg">就绪</span><span data-role="count">0 项</span></div>
  `;

  const pathEl = container.querySelector('[data-testid="files-path"]');
  const listWrap = container.querySelector('[data-testid="files-list"]');
  const tbody = container.querySelector('[data-role="rows"]');
  const msgEl = container.querySelector('[data-role="msg"]');
  const countEl = container.querySelector('[data-role="count"]');

  let lastClickIdx = -1;
  const send = (payload) => window.osBridge.app.msg(sysId, 'files', winId, payload);

  container.querySelectorAll('.files-nav-btn').forEach((b) => {
    b.addEventListener('click', () => send({ cmd: 'nav', path: b.getAttribute('data-file-path') }));
  });
  container.querySelector('[data-role="up"]').addEventListener('click', () => send({ cmd: 'up' }));
  pathEl.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') send({ cmd: 'nav', path: pathEl.value.trim() || '/' });
  });
  container.querySelectorAll('th[data-sort]').forEach((th) => {
    th.addEventListener('click', () => send({ cmd: 'sort', field: th.getAttribute('data-sort') }));
  });
  container.querySelector('[data-testid="files-new-file"]').addEventListener('click', async () => {
    const name = await env.promptText('新建文件', '文件名：', 'demo.sys');
    if (name) send({ cmd: 'new_file', name, content: '' });
  });
  container.querySelector('[data-testid="files-new-folder"]').addEventListener('click', async () => {
    const name = await env.promptText('新建文件夹', '文件夹名称：', 'folder');
    if (name) send({ cmd: 'new_folder', name });
  });
  container.querySelector('[data-testid="files-open"]').addEventListener('click', () => {
    const first = [...selected][0];
    if (!first) return;
    const ent = entries.find((x) => x.path === first);
    if (ent && ent.type === 'dir') send({ cmd: 'nav', path: first });
    else env.openFile(sysId, first);
  });
  container.querySelector('[data-testid="files-copy"]').addEventListener('click', () => send({ cmd: 'copy', paths: [...selected] }));
  container.querySelector('[data-testid="files-paste"]').addEventListener('click', () => send({ cmd: 'paste' }));
  container.querySelector('[data-role="import"]').addEventListener('click', async () => {
    const r = await window.osBridge.fs.importHost(sysId, curPath);
    if (r && !r.ok && !r.canceled && env.toast) env.toast('导入失败', r.error || '未知错误');
    send({ cmd: 'refresh' });
  });
  container.querySelector('[data-role="del"]').addEventListener('click', () => send({ cmd: 'delete', paths: [...selected] }));

  let lastSig = '';
  function update(appState) {
    if (!appState) return;
    curPath = appState.path || '/';
    entries = appState.entries || [];
    listWrap.setAttribute('data-drop-dir', curPath);
    if (document.activeElement !== pathEl) pathEl.value = curPath;
    container.querySelectorAll('.files-nav-btn').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-file-path') === curPath);
    });
    msgEl.textContent = appState.error ? `错误: ${appState.error}` : (appState.message || `目录: ${curPath}`);
    countEl.textContent = `${entries.length} 项`;

    const sig = JSON.stringify([curPath, entries, [...selected]]);
    if (sig === lastSig) return;
    lastSig = sig;
    tbody.innerHTML = entries.map((e) => `
      <tr class="files-item ${selected.has(e.path) ? 'selected' : ''}"
          data-testid="files-item" data-system-id="${sysId}" data-window-id="${winId}"
          data-file-path="${esc(e.path)}" data-entry-type="${e.type}">
        <td style="display:flex;align-items:center;gap:5px">${e.type === 'dir' ? icon('folder', 14) : icon('file', 14)}<span>${esc(e.name)}</span></td>
        <td>${e.type === 'dir' ? '目录' : '文件'}</td>
        <td class="mono">${e.type === 'dir' ? '—' : fmtBytes(e.size)}</td>
      </tr>
    `).join('') || `<tr><td colspan="3" style="text-align:center;color:#94A3B8;padding:18px">空目录（可将任意层文件拖入此处）</td></tr>`;

    tbody.querySelectorAll('.files-item').forEach((tr, rowIdx) => {
      const p = tr.getAttribute('data-file-path');
      const typ = tr.getAttribute('data-entry-type');
      tr.addEventListener('click', (e) => {
        if (e.shiftKey && lastClickIdx >= 0) {
          const lo = Math.min(lastClickIdx, rowIdx);
          const hi = Math.max(lastClickIdx, rowIdx);
          selected = new Set(entries.slice(lo, hi + 1).map((x) => x.path));
        } else if (e.ctrlKey || e.metaKey) {
          if (selected.has(p)) selected.delete(p); else selected.add(p);
          lastClickIdx = rowIdx;
        } else {
          selected = new Set([p]);
          lastClickIdx = rowIdx;
        }
        lastSig = '';
        update(appState);
      });
      tr.addEventListener('dblclick', () => {
        if (typ === 'dir') { selected.clear(); send({ cmd: 'nav', path: p }); }
        else env.openFile(sysId, p);
      });
      tr.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!selected.has(p)) { selected = new Set([p]); lastSig = ''; update(appState); }
        env.showContextMenu(e.clientX, e.clientY, [
          { label: '打开', action: () => typ === 'dir' ? (selected.clear(), send({ cmd: 'nav', path: p })) : env.openFile(sysId, p) },
          { label: '复制', action: () => send({ cmd: 'copy', paths: [...selected] }) },
          { label: '剪切', action: () => send({ cmd: 'cut', paths: [...selected] }) },
          { label: '重命名', action: async () => {
            const oldName = p.split('/').pop();
            const nn = await env.promptText('重命名', '输入新名称：', oldName);
            if (nn && nn !== oldName) send({ cmd: 'rename', path: p, newName: nn });
          }},
          { label: '删除', action: () => send({ cmd: 'delete', paths: [...selected] }) },
          { label: '导出到本机…', action: () => window.osBridge.fs.exportHost(sysId, p) },
        ]);
      });
      if (typ === 'file') {
        tr.addEventListener('pointerdown', (e) => {
          if (e.button !== 0) return;
          env.beginFileDrag(e, sysId, p, p.split('/').pop());
        });
      }
    });
  }
  return { update, refresh: () => send({ cmd: 'refresh' }) };
}

// Recursive Subsystem Desktop Component
export function mountSubsystemView(hostEl, sysId, env) {
  hostEl.style.display = 'flex';
  hostEl.style.flexDirection = 'column';
  hostEl.style.height = '100%';
  hostEl.style.width = '100%';
  hostEl.innerHTML = `
    <div class="sub-sys-bar" data-role="sys-bar">
      <span class="badge" data-role="depth-badge">L?</span>
      <span class="mono" data-role="vclock" style="min-width:50px">0.0s</span>
      <div class="meter-bar" style="width:48px;height:6px;background:rgba(255,255,255,0.18)"><div class="meter-fill" data-role="bbar" style="width:0%"></div></div>
      <span class="mono" data-role="btext" style="font-size:10px;opacity:0.8">0/0</span>
      <select class="field-select" data-role="rate" style="height:20px;font-size:10.5px;background:#1E293B;color:#F8FAFC;border-color:rgba(255,255,255,0.2)">
        <option value="0.25">0.25x</option>
        <option value="0.5">0.5x</option>
        <option value="1" selected>1x</option>
        <option value="2">2x</option>
        <option value="4">4x</option>
      </select>
      <button class="btn" data-role="pause-btn"></button>
      <button class="btn" data-role="step-btn" title="单步执行一个 40ms 逻辑步">单步</button>
      <button class="btn" data-role="restart-btn" data-testid="system-restart" data-target-system-id="${sysId}">重启</button>
      <button class="btn" data-role="kernel-btn" data-testid="kernel-open" data-target-system-id="${sysId}">内核</button>
      <button class="btn" data-role="snap-btn">快照</button>
      <button class="btn" data-role="fork-btn">分叉</button>
      <button class="btn" data-role="back-parent" title="返回父桌面">↑父级</button>
    </div>
    <div style="position:relative;flex:1;min-height:0;overflow:hidden">
      <div class="os-desktop sub-desktop" data-testid="os-desktop" data-system-id="${sysId}" data-role="desktop">
        <div class="desktop-area" data-role="area">
          <div class="desktop-layer-chip" data-role="layer-chip"></div>
          <div class="desktop-icons" data-role="icons"></div>
          <div data-role="win-layer"></div>
        </div>
        <div class="start-menu" data-testid="start-menu" data-system-id="${sysId}" data-role="start-menu" style="display:none"></div>
        <div class="os-taskbar" data-system-id="${sysId}">
          <div class="tb-left">
            <button class="tb-start" data-testid="start-toggle" data-system-id="${sysId}" data-role="start-btn">${icon('logo', 15)}<span>开始</span></button>
          </div>
          <div class="tb-center" data-role="tb-wins"></div>
          <div class="tb-right">
            <div class="tb-clock mono" data-role="clock" style="font-size:10.5px">00:00</div>
          </div>
        </div>
        <div class="paused-veil" data-role="paused-veil" style="display:none"><div class="paused-chip">已暂停（等待恢复或单步）</div></div>
        <div class="kernel-error-overlay" data-testid="kernel-error" data-system-id="${sysId}" data-role="kerr" style="display:none">
          <div style="font-size:16px;font-weight:700">内核错误 — 子系统已停止</div>
          <div class="mono" data-role="kerr-msg" style="font-size:12px;max-width:90%"></div>
          <div style="display:flex;gap:8px">
            <button class="btn btn-primary" data-role="kerr-edit">在父系统打开内核</button>
            <button class="btn" data-role="kerr-restart">重新启动</button>
          </div>
        </div>
      </div>
    </div>
  `;

  const desktop = hostEl.querySelector('[data-role="desktop"]');
  const area = hostEl.querySelector('[data-role="area"]');
  const iconsEl = hostEl.querySelector('[data-role="icons"]');
  const winLayer = hostEl.querySelector('[data-role="win-layer"]');
  const startMenuEl = hostEl.querySelector('[data-role="start-menu"]');
  const tbWins = hostEl.querySelector('[data-role="tb-wins"]');
  const clockEl = hostEl.querySelector('[data-role="clock"]');
  const depthBadge = hostEl.querySelector('[data-role="depth-badge"]');
  const layerChip = hostEl.querySelector('[data-role="layer-chip"]');
  const vclockEl = hostEl.querySelector('[data-role="vclock"]');
  const bbarEl = hostEl.querySelector('[data-role="bbar"]');
  const btextEl = hostEl.querySelector('[data-role="btext"]');
  const rateEl = hostEl.querySelector('[data-role="rate"]');
  const pauseBtn = hostEl.querySelector('[data-role="pause-btn"]');
  const stepBtn = hostEl.querySelector('[data-role="step-btn"]');
  const restartBtn = hostEl.querySelector('[data-role="restart-btn"]');
  const kernelBtn = hostEl.querySelector('[data-role="kernel-btn"]');
  const snapBtn = hostEl.querySelector('[data-role="snap-btn"]');
  const forkBtn = hostEl.querySelector('[data-role="fork-btn"]');
  const pausedVeil = hostEl.querySelector('[data-role="paused-veil"]');
  const kerrEl = hostEl.querySelector('[data-role="kerr"]');
  const kerrMsg = hostEl.querySelector('[data-role="kerr-msg"]');

  let myParentId = 'outer';
  let myDepth = 1;
  let lastVpW = 0, lastVpH = 0;
  let iconsReady = false;
  let startReady = false;
  const winNodes = new Map(); // winId -> { el, body, ctrl, appId }

  // Report unscaled local viewport size straight to wm.sys (immune to ancestor CSS zoom!)
  const ro = new ResizeObserver(() => {
    const w = Math.round(desktop.clientWidth);
    const h = Math.round(desktop.clientHeight);
    if (w > 120 && h > 100 && (Math.abs(w - lastVpW) > 4 || Math.abs(h - lastVpH) > 4)) {
      lastVpW = w; lastVpH = h;
      window.osBridge.wm.msg(sysId, { type: 'resize_viewport', w, h });
    }
  });
  ro.observe(desktop);

  const toLocalCoords = (e) => {
    const r = area.getBoundingClientRect();
    const sx = (area.clientWidth || r.width || 1) / Math.max(1, r.width);
    const sy = (area.clientHeight || r.height || 1) / Math.max(1, r.height);
    return {
      x: Math.round((e.clientX - r.left) * sx),
      y: Math.round((e.clientY - r.top) * sy),
    };
  };

  // Header controls
  pauseBtn.addEventListener('click', () => {
    const isPaused = pauseBtn.getAttribute('data-paused') === '1';
    if (isPaused) window.osBridge.sys.resume(sysId);
    else window.osBridge.sys.pause(sysId);
  });
  stepBtn.addEventListener('click', () => window.osBridge.sys.step(sysId));
  restartBtn.addEventListener('click', () => window.osBridge.sys.restart(sysId));
  kernelBtn.addEventListener('click', () => env.openKernelEditor(myParentId, sysId));
  snapBtn.addEventListener('click', async () => {
    const r = await window.osBridge.snap.create(sysId);
    if (r.ok) env.toast('快照已保存', `${sysId} → ${myParentId}:${r.path}`);
    else env.toast('快照失败', r.error || '未知错误');
  });
  forkBtn.addEventListener('click', async () => {
    const s = await window.osBridge.snap.create(sysId);
    if (s.ok) {
      const f = await window.osBridge.snap.fork(myParentId, myParentId, s.path);
      if (f && f.ok && env.openSubsystemWindow) env.openSubsystemWindow(myParentId, f.sysId);
    }
  });
  hostEl.querySelector('[data-role="back-parent"]').addEventListener('click', () => env.focusParentOf(sysId));
  hostEl.querySelector('[data-role="kerr-edit"]').addEventListener('click', () => env.openKernelEditor(myParentId, sysId));
  hostEl.querySelector('[data-role="kerr-restart"]').addEventListener('click', () => window.osBridge.sys.restart(sysId));
  rateEl.addEventListener('change', () => window.osBridge.sys.rate(sysId, Number(rateEl.value)));

  // Start button
  hostEl.querySelector('[data-role="start-btn"]').addEventListener('click', (e) => {
    e.stopPropagation();
    window.osBridge.wm.msg(sysId, { type: 'toggle_start' });
  });

  // Desktop blank area click & context menu
  area.addEventListener('pointerdown', (e) => {
    if (e.target === area || e.target === iconsEl) {
      const pt = toLocalCoords(e);
      window.osBridge.wm.rawInput(sysId, { kind: 'pointerdown', x: pt.x, y: pt.y });
    }
  });
  area.addEventListener('contextmenu', (e) => {
    if (e.target !== area && e.target !== iconsEl) return;
    e.preventDefault();
    e.stopPropagation();
    env.showContextMenu(e.clientX, e.clientY, [
      { label: '打开三维场景播放器', action: () => window.osBridge.wm.msg(sysId, { type: 'open_window', appId: 'player' }) },
      { label: '打开图表工作台', action: () => window.osBridge.wm.msg(sysId, { type: 'open_window', appId: 'charts' }) },
      { label: '打开文件管理器', action: () => window.osBridge.wm.msg(sysId, { type: 'open_window', appId: 'files' }) },
      { label: '打开编辑器', action: () => window.osBridge.wm.msg(sysId, { type: 'open_window', appId: 'editor' }) },
      { label: '打开进程管理器', action: () => window.osBridge.wm.msg(sysId, { type: 'open_window', appId: 'tasks' }) },
      '-',
      { label: '新建直属子系统', action: () => env.createSubsystem(sysId) },
    ]);
  });

  // Window drag/resize forwarded strictly as raw pointer events into wm.sys!
  let wmDragActive = false;
  const onMove = (e) => {
    if (!wmDragActive) return;
    const pt = toLocalCoords(e);
    window.osBridge.wm.rawInput(sysId, { kind: 'pointermove', x: pt.x, y: pt.y });
  };
  const onUp = (e) => {
    if (!wmDragActive) return;
    wmDragActive = false;
    const pt = toLocalCoords(e);
    window.osBridge.wm.rawInput(sysId, { kind: 'pointerup', x: pt.x, y: pt.y });
  };
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
  const onKey = (e) => {
    if (e.key === 'Escape') window.osBridge.wm.rawInput(sysId, { kind: 'escape' });
  };
  desktop.addEventListener('keydown', onKey);
  desktop.tabIndex = -1;

  function renderDesktopIcons(apps) {
    if (iconsReady) return;
    iconsReady = true;
    iconsEl.innerHTML = apps.map((a) => `
      <div class="desktop-icon" data-testid="desktop-icon" data-system-id="${sysId}" data-app-id="${a.appId}">
        <div class="icon-art">${icon(a.icon || a.appId, 28)}</div>
        <div class="icon-label">${esc(a.title)}</div>
      </div>
    `).join('');
    iconsEl.querySelectorAll('.desktop-icon').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        iconsEl.querySelectorAll('.desktop-icon').forEach((x) => x.classList.remove('selected'));
        el.classList.add('selected');
      });
      el.addEventListener('dblclick', (e) => {
        e.stopPropagation();
        const aid = el.getAttribute('data-app-id');
        if (aid === 'system_new') env.createSubsystem(sysId);
        else window.osBridge.wm.msg(sysId, { type: 'open_window', appId: aid });
      });
    });
  }

  function renderStartMenu() {
    if (startReady) return;
    startReady = true;
    const launchable = [
      ['player', '三维场景播放器', 'launch-player'],
      ['charts', '图表工作台', 'launch-charts'],
      ['files', '文件管理器', 'launch-files'],
      ['editor', '文本与程序编辑器', 'launch-editor'],
      ['tasks', '进程管理器', 'launch-tasks'],
    ];
    startMenuEl.innerHTML = `
      <div style="font-size:11px;font-weight:700;opacity:0.75;padding:2px 4px">${esc(sysId)} · 应用</div>
      <div class="start-grid">
        ${launchable.map(([aid, lbl, tid]) => `
          <button class="start-item" data-testid="${tid}" data-system-id="${sysId}" data-app-id="${aid}">
            ${icon(aid, 20)}<span>${lbl}</span>
          </button>
        `).join('')}
        <button class="start-item" data-testid="system-new" data-system-id="${sysId}" data-role="sm-new-sub">
          ${icon('subsystem', 20)}<span>新建子系统</span>
        </button>
        <button class="start-item" data-role="sm-help">
          ${icon('help', 20)}<span>操作说明</span>
        </button>
      </div>
    `;
    startMenuEl.querySelectorAll('[data-app-id]').forEach((b) => {
      b.addEventListener('click', () => {
        window.osBridge.wm.msg(sysId, { type: 'open_window', appId: b.getAttribute('data-app-id') });
      });
    });
    startMenuEl.querySelector('[data-role="sm-new-sub"]').addEventListener('click', () => {
      window.osBridge.wm.msg(sysId, { type: 'toggle_start', open: false });
      env.createSubsystem(sysId);
    });
    startMenuEl.querySelector('[data-role="sm-help"]').addEventListener('click', () => {
      window.osBridge.wm.msg(sysId, { type: 'open_window', appId: 'help' });
    });
  }

  function createSubWindowDOM(w) {
    const isSub = w.appId === 'subsystem';
    const el = document.createElement('div');
    el.className = `app-window ${isSub ? 'subsystem-win' : ''}`;
    el.setAttribute('data-testid', 'app-window');
    el.setAttribute('data-system-id', sysId);
    el.setAttribute('data-window-id', w.id);
    el.setAttribute('data-app-id', w.appId);
    if (w.appId === 'projection' && w.meta) {
      el.setAttribute('data-source-system-id', w.meta.sourceSystemId || '');
      el.setAttribute('data-source-window-id', w.meta.sourceWindowId || '');
      el.setAttribute('data-source-app-id', w.meta.sourceAppId || '');
    }

    const canProject = w.appId === 'player' || w.appId === 'charts';
    el.innerHTML = `
      <div class="window-titlebar" data-testid="window-titlebar" data-system-id="${sysId}" data-window-id="${w.id}">
        <div class="win-title-left">
          <span class="win-icon">${icon(w.appId, 15)}</span>
          <span class="win-title-text" data-role="title">${esc(w.title)}</span>
        </div>
        <div class="win-controls">
          ${canProject ? `<button class="win-ctrl-btn proj-btn" data-testid="window-project" data-system-id="${sysId}" data-window-id="${w.id}">投送</button>` : ''}
          <button class="win-ctrl-btn" data-testid="window-minimize" data-system-id="${sysId}" data-window-id="${w.id}" aria-label="最小化">—</button>
          <button class="win-ctrl-btn" data-testid="window-maximize" data-system-id="${sysId}" data-window-id="${w.id}" aria-label="最大化">□</button>
          <button class="win-ctrl-btn close-btn" data-testid="window-close" data-system-id="${sysId}" data-window-id="${w.id}" aria-label="关闭">×</button>
        </div>
      </div>
      <div class="window-body" data-role="body"></div>
      <div class="resize-handle resize-e" data-testid="window-resize" data-system-id="${sysId}" data-window-id="${w.id}" data-edge="e"></div>
      <div class="resize-handle resize-s" data-edge="s"></div>
      <div class="resize-handle resize-se" data-edge="se"></div>
      <div class="resize-handle resize-w" data-edge="w"></div>
    `;

    const titlebar = el.querySelector('[data-testid="window-titlebar"]');
    const body = el.querySelector('[data-role="body"]');

    el.addEventListener('pointerdown', (e) => {
      const pt = toLocalCoords(e);
      window.osBridge.wm.rawInput(sysId, { kind: 'pointerdown', x: pt.x, y: pt.y });
    });
    titlebar.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      const pt = toLocalCoords(e);
      wmDragActive = true;
      window.osBridge.wm.rawInput(sysId, { kind: 'pointerdown', x: pt.x, y: pt.y, localAction: 'move' });
    });
    titlebar.addEventListener('dblclick', (e) => {
      if (e.target.closest('button')) return;
      window.osBridge.wm.msg(sysId, { type: 'maximize_window', winId: w.id });
    });
    el.querySelectorAll('.resize-handle').forEach((rh) => {
      rh.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        const pt = toLocalCoords(e);
        wmDragActive = true;
        window.osBridge.wm.rawInput(sysId, { kind: 'pointerdown', x: pt.x, y: pt.y, localAction: 'resize', edge: rh.getAttribute('data-edge') });
      });
    });

    el.querySelector('[data-testid="window-minimize"]').addEventListener('click', (e) => {
      e.stopPropagation();
      window.osBridge.wm.msg(sysId, { type: 'minimize_window', winId: w.id });
    });
    el.querySelector('[data-testid="window-maximize"]').addEventListener('click', (e) => {
      e.stopPropagation();
      window.osBridge.wm.msg(sysId, { type: 'maximize_window', winId: w.id });
    });
    el.querySelector('[data-testid="window-close"]').addEventListener('click', async (e) => {
      e.stopPropagation();
      if (w.appId === 'subsystem' && w.meta && w.meta.childSysId) {
        const ok = await env.confirmStop(w.meta.childSysId);
        if (ok) {
          await window.osBridge.sys.stop(w.meta.childSysId);
          window.osBridge.wm.msg(sysId, { type: 'close_window', winId: w.id });
        }
      } else if (w.appId === 'projection' && w.meta && w.meta.projId) {
        window.osBridge.proj.close(w.meta.projId);
      } else {
        window.osBridge.wm.msg(sysId, { type: 'close_window', winId: w.id });
      }
    });

    const projBtn = el.querySelector('[data-testid="window-project"]');
    if (projBtn) {
      projBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        env.openProjectMenu(projBtn, sysId, w.id, w.appId);
      });
    }

    // Mount app UI strictly for this window
    let ctrl = null;
    if (w.appId === 'player') {
      ctrl = mountPlayerUI(body, {
        sysId,
        windowId: w.id,
        isProjection: false,
        sendTimeline: (p) => window.osBridge.app.msg(sysId, 'player_timeline', w.id, p),
        sendScene: (p) => window.osBridge.app.msg(sysId, 'player_scene', w.id, p),
        onOpenFilePicker: async () => {
          const path = await env.pickSceneFile(sysId);
          if (path) window.osBridge.app.msg(sysId, 'player_timeline', w.id, { type: 'open_scene', path });
        },
      });
    } else if (w.appId === 'charts') {
      ctrl = mountChartsUI(body, {
        sysId,
        windowId: w.id,
        isProjection: false,
        sendRecv: (p) => window.osBridge.app.msg(sysId, 'chart_recv', w.id, p),
        sendRender: (p) => window.osBridge.app.msg(sysId, 'chart_render', w.id, p),
      });
    } else if (w.appId === 'files') {
      ctrl = mountSubFiles(body, sysId, w.id, env);
    } else if (w.appId === 'editor') {
      ctrl = mountEditor(body, sysId, w.id, w.meta, env);
    } else if (w.appId === 'tasks') {
      ctrl = mountTasksManager(body, sysId, w.id, env);
    } else if (w.appId === 'help') {
      ctrl = mountHelp(body);
    } else if (w.appId === 'subsystem' && w.meta && w.meta.childSysId) {
      ctrl = mountSubsystemView(body, w.meta.childSysId, env);
    } else if (w.appId === 'projection' && w.meta && w.meta.projId) {
      const pMeta = w.meta;
      const banner = document.createElement('div');
      banner.className = 'proj-frozen-banner';
      banner.style.display = 'none';
      banner.textContent = '源系统或祖先已暂停 — 外框仍可操作，内容已冻结';
      const inner = document.createElement('div');
      inner.style.flex = '1';
      inner.style.minHeight = '0';
      inner.style.display = 'flex';
      inner.style.flexDirection = 'column';
      body.appendChild(banner);
      body.appendChild(inner);
      if (pMeta.sourceAppId === 'player') {
        const pCtrl = mountPlayerUI(inner, {
          sysId, windowId: w.id, isProjection: true,
          sendTimeline: (p) => window.osBridge.proj.input(pMeta.projId, 'player_timeline', p),
          sendScene: (p) => window.osBridge.proj.input(pMeta.projId, 'player_scene', p),
          onOpenFilePicker: async () => {
            const path = await env.pickSceneFile(pMeta.sourceSystemId);
            if (path) window.osBridge.proj.input(pMeta.projId, 'player_timeline', { type: 'open_scene', path });
          },
        });
        ctrl = { kind: 'projection', pMeta, banner, innerCtrl: pCtrl, destroy: () => { if (pCtrl && pCtrl.destroy) pCtrl.destroy(); } };
      } else {
        const cCtrl = mountChartsUI(inner, {
          sysId, windowId: w.id, isProjection: true,
          sendRecv: (p) => window.osBridge.proj.input(pMeta.projId, 'chart_recv', p),
          sendRender: (p) => window.osBridge.proj.input(pMeta.projId, 'chart_render', p),
        });
        ctrl = { kind: 'projection', pMeta, banner, innerCtrl: cCtrl };
      }
    }

    winLayer.appendChild(el);
    return { el, body, ctrl, appId: w.appId, meta: w.meta };
  }

  function update(osState, sceneCache) {
    const sys = osState.systems.find((s) => s.id === sysId);
    if (!sys) return;

    myParentId = sys.parentId;
    myDepth = sys.depth;

    desktop.className = `os-desktop sub-desktop depth-${Math.min(4, sys.depth)}`;
    desktop.style.backgroundImage = `url('${depthWallpaper(sys.depth)}')`;
    depthBadge.className = `badge badge-depth-${Math.min(4, sys.depth)}`;
    depthBadge.textContent = `L${sys.depth} · ${sys.id}`;
    layerChip.textContent = `L${sys.depth} · ${sys.id} · ${sys.scheduler}`;

    vclockEl.textContent = `${(sys.virtualTime / 1000).toFixed(1)}s`;
    clockEl.textContent = `${(sys.virtualTime / 1000).toFixed(1)}s`;
    const pct = sys.stats.granted ? Math.min(100, (sys.stats.tickUsed / sys.stats.granted) * 100) : 0;
    bbarEl.style.width = `${pct.toFixed(1)}%`;
    btextEl.textContent = `${sys.stats.tickUsed}/${sys.stats.granted}`;
    if (document.activeElement !== rateEl) rateEl.value = String(sys.timeRate || 1);

    pauseBtn.setAttribute('data-paused', sys.paused ? '1' : '0');
    pauseBtn.setAttribute('data-testid', sys.paused ? 'system-resume' : 'system-pause');
    pauseBtn.setAttribute('data-target-system-id', sysId);
    pauseBtn.textContent = sys.paused ? '继续' : '暂停';
    pauseBtn.className = `btn ${sys.paused ? 'btn-warn' : ''}`;
    stepBtn.disabled = sys.ancestorPaused || sys.status !== 'running';

    pausedVeil.style.display = sys.effectivelyPaused && sys.status === 'running' ? 'flex' : 'none';
    if (sys.status === 'error') {
      kerrEl.style.display = 'flex';
      kerrMsg.textContent = (sys.kernelError && sys.kernelError.message) || '未知内核错误';
    } else {
      kerrEl.style.display = 'none';
    }

    const wm = sys.wm;
    if (!wm) return;
    renderDesktopIcons(wm.desktopApps || []);
    renderStartMenu();
    startMenuEl.style.display = wm.startMenuOpen ? 'flex' : 'none';

    const aliveIds = new Set();
    const wins = wm.windows || [];
    for (const w of wins) {
      aliveIds.add(w.id);
      let entry = winNodes.get(w.id);
      if (!entry) {
        entry = createSubWindowDOM(w);
        winNodes.set(w.id, entry);
      }
      const el = entry.el;
      el.style.left = `${w.x}px`;
      el.style.top = `${w.y}px`;
      el.style.width = `${w.w}px`;
      el.style.height = `${w.h}px`;
      el.style.zIndex = String(w.z || 10);
      el.classList.toggle('focused', wm.focusedWinId === w.id);
      el.classList.toggle('minimized', w.state === 'minimized');
      el.classList.toggle('maximized', w.state === 'maximized');
      el.querySelector('[data-role="title"]').textContent = w.title;

      // Update inner app from authoritative kernel display state
      if (w.appId === 'player' && entry.ctrl) {
        const ps = sys.players && sys.players[w.id];
        const fx = sys.fx && sys.fx[w.id];
        const hash = sys.sceneHashes && sys.sceneHashes[w.id];
        const json = hash ? sceneCache.get(hash) : null;
        entry.ctrl.update(ps, fx, hash, json, sys.effectivelyPaused);
      } else if (w.appId === 'charts' && entry.ctrl) {
        entry.ctrl.update(sys.charts && sys.charts[w.id], osState.outer.openWorkbooks, sys.effectivelyPaused);
      } else if (w.appId === 'files' && entry.ctrl) {
        entry.ctrl.update(sys.apps && sys.apps[w.id]);
      } else if (w.appId === 'tasks' && entry.ctrl) {
        entry.ctrl.update(osState);
      } else if (w.appId === 'subsystem' && entry.ctrl) {
        entry.ctrl.update(osState, sceneCache);
      } else if (w.appId === 'projection' && entry.ctrl && entry.ctrl.kind === 'projection') {
        const pm = entry.ctrl.pMeta;
        const srcSys = osState.systems.find((s) => s.id === pm.sourceSystemId);
        const srcFrozen = !srcSys || srcSys.effectivelyPaused || srcSys.status !== 'running';
        entry.ctrl.banner.style.display = srcFrozen ? 'block' : 'none';
        if (srcSys) {
          if (pm.sourceAppId === 'player') {
            const ps = srcSys.players && srcSys.players[pm.sourceWindowId];
            const fx = srcSys.fx && srcSys.fx[pm.sourceWindowId];
            const hash = srcSys.sceneHashes && srcSys.sceneHashes[pm.sourceWindowId];
            entry.ctrl.innerCtrl.update(ps, fx, hash, hash ? sceneCache.get(hash) : null, srcFrozen);
          } else {
            entry.ctrl.innerCtrl.update(srcSys.charts && srcSys.charts[pm.sourceWindowId], osState.outer.openWorkbooks, srcFrozen);
          }
        }
      }
    }

    // Remove closed windows cleanly
    for (const [wid, entry] of Array.from(winNodes.entries())) {
      if (!aliveIds.has(wid)) {
        if (entry.ctrl && entry.ctrl.destroy) entry.ctrl.destroy();
        entry.el.remove();
        winNodes.delete(wid);
      }
    }

    // Taskbar window items
    const tbHtml = wins.map((w) => `
      <button class="tb-item ${wm.focusedWinId === w.id ? 'focused' : ''} ${w.state === 'minimized' ? 'minimized' : ''}"
              data-testid="taskbar-item" data-system-id="${sysId}" data-window-id="${w.id}">
        ${icon(w.appId, 13)}<span class="tb-item-title">${esc(w.title)}</span>
      </button>
    `).join('');
    if (tbWins.innerHTML !== tbHtml) {
      tbWins.innerHTML = tbHtml;
      tbWins.querySelectorAll('.tb-item').forEach((btn) => {
        btn.addEventListener('click', () => {
          const wid = btn.getAttribute('data-window-id');
          if (wm.focusedWinId === wid) window.osBridge.wm.msg(sysId, { type: 'minimize_window', winId: wid });
          else window.osBridge.wm.msg(sysId, { type: 'focus_window', winId: wid });
        });
      });
    }
  }

  function destroy() {
    ro.disconnect();
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onUp);
    desktop.removeEventListener('keydown', onKey);
    for (const entry of winNodes.values()) {
      if (entry.ctrl && entry.ctrl.destroy) entry.ctrl.destroy();
    }
    winNodes.clear();
  }

  return { update, destroy, sysId, winNodes };
}
