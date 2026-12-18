// Root (outer) Desktop Applications:
// File Manager, Spreadsheet, Editor, Task Manager, Settings, Chromium Browser, Help, Widgets & Notifications.

import { icon } from './icons.js';
import { MANUAL_SECTIONS } from './manual-content.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fmtBytes = (b) => b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : (b >= 1024 ? (b / 1024).toFixed(1) + ' KB' : Math.round(b || 0) + ' B');

function colLetter(i) {
  let s = '';
  let n = i;
  while (n >= 0) {
    s = String.fromCharCode((n % 26) + 65) + s;
    n = Math.floor(n / 26) - 1;
  }
  return s;
}

// =========================================================================
// 1. File Manager (outer) — supports cross-layer drag-and-drop & Trash restore
// =========================================================================
export function mountOuterFiles(body, win, env) {
  const sysId = 'outer';
  const wid = win.id;
  let curPath = (win.meta && win.meta.path) || '/Documents';
  let entries = [];
  let selected = new Set();
  let clipboard = null; // { mode: 'copy'|'cut', paths: [] }
  let statusMsg = '';

  body.innerHTML = `
    <div class="app-toolbar">
      <button class="btn btn-sm" data-role="up" title="上级目录">↑</button>
      <input class="field-input mono" data-testid="files-path" data-system-id="${sysId}" data-window-id="${wid}" value="${esc(curPath)}" style="flex:1;min-width:120px" />
      <button class="btn btn-sm" data-testid="files-new-file" data-system-id="${sysId}" data-window-id="${wid}">新建文件</button>
      <button class="btn btn-sm" data-testid="files-new-folder" data-system-id="${sysId}" data-window-id="${wid}">新建文件夹</button>
      <button class="btn btn-sm" data-testid="files-open" data-system-id="${sysId}" data-window-id="${wid}">打开</button>
      <button class="btn btn-sm" data-testid="files-copy" data-system-id="${sysId}" data-window-id="${wid}">复制</button>
      <button class="btn btn-sm" data-role="cut">剪切</button>
      <button class="btn btn-sm" data-testid="files-paste" data-system-id="${sysId}" data-window-id="${wid}">粘贴</button>
      <button class="btn btn-sm" data-role="rename">重命名</button>
      <button class="btn btn-sm btn-danger" data-role="delete">删除</button>
      <button class="btn btn-sm" data-role="restore" style="display:none">恢复</button>
      <button class="btn btn-sm btn-danger" data-role="empty-trash" style="display:none">清空回收站</button>
      <button class="btn btn-sm" data-role="export">导出</button>
      <button class="btn btn-sm" data-role="import">导入</button>
    </div>
    <div class="files-layout">
      <div class="files-sidebar">
        ${[
          ['/', '根目录'],
          ['/Documents', '文档'],
          ['/Downloads', '下载'],
          ['/Demo', '示例素材'],
          ['/Subsystems', '子系统内核'],
          ['/Trash', '回收站'],
        ].map(([p, lbl]) => `
          <button class="files-nav-btn" data-testid="files-nav" data-system-id="${sysId}" data-window-id="${wid}" data-file-path="${p}">
            ${p === '/Trash' ? icon('trash', 14) : icon('folder', 14)}<span>${lbl}</span>
          </button>`).join('')}
      </div>
      <div class="files-main" data-testid="files-list" data-system-id="${sysId}" data-window-id="${wid}" data-drop-sys="outer" data-drop-dir="${esc(curPath)}">
        <table class="files-table">
          <thead><tr><th>名称</th><th style="width:72px">类型</th><th style="width:84px">大小</th></tr></thead>
          <tbody data-role="rows"></tbody>
        </table>
      </div>
    </div>
    <div class="app-statusbar"><span data-role="status">就绪</span><span data-role="count">0 项</span></div>
  `;

  const pathEl = body.querySelector('[data-testid="files-path"]');
  const listWrap = body.querySelector('[data-testid="files-list"]');
  const tbody = body.querySelector('[data-role="rows"]');
  const statusEl = body.querySelector('[data-role="status"]');
  const countEl = body.querySelector('[data-role="count"]');
  const restoreBtn = body.querySelector('[data-role="restore"]');
  const emptyTrashBtn = body.querySelector('[data-role="empty-trash"]');
  let lastClickIdx = -1;

  async function refresh() {
    const isTrash = curPath === '/Trash';
    if (isTrash) listWrap.removeAttribute('data-drop-sys');
    else listWrap.setAttribute('data-drop-sys', 'outer');
    listWrap.setAttribute('data-drop-dir', curPath);
    pathEl.value = curPath;
    restoreBtn.style.display = isTrash ? 'inline-flex' : 'none';
    emptyTrashBtn.style.display = isTrash ? 'inline-flex' : 'none';
    const delBtn = body.querySelector('[data-role="delete"]');
    if (delBtn) delBtn.textContent = isTrash ? '永久删除' : '删除';
    ['[data-testid="files-new-file"]', '[data-testid="files-new-folder"]', '[data-testid="files-open"]', '[data-testid="files-copy"]', '[data-role="cut"]', '[data-testid="files-paste"]', '[data-role="rename"]', '[data-role="import"]'].forEach((sel) => {
      const b = body.querySelector(sel);
      if (b) b.style.display = isTrash ? 'none' : 'inline-flex';
    });
    body.querySelectorAll('.files-nav-btn').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-file-path') === curPath);
    });
    const res = await window.osBridge.fs.list('outer', curPath);
    if (!res.ok) {
      statusEl.textContent = res.error || '无法读取目录';
      tbody.innerHTML = '';
      return;
    }
    entries = res.entries || [];
    tbody.innerHTML = entries.map((e) => `
      <tr class="files-item ${selected.has(e.path) ? 'selected' : ''}"
          data-testid="files-item" data-system-id="${sysId}" data-window-id="${wid}"
          data-file-path="${esc(e.path)}" data-entry-type="${e.type}">
        <td style="display:flex;align-items:center;gap:6px">${e.type === 'dir' ? icon('folder', 15) : icon('file', 15)}<span>${esc(e.name)}</span></td>
        <td>${e.type === 'dir' ? '文件夹' : '文件'}</td>
        <td class="mono">${e.type === 'dir' ? '—' : fmtBytes(e.size)}</td>
      </tr>
    `).join('') || `<tr><td colspan="3" style="text-align:center;color:#94A3B8;padding:24px">目录为空（可从其他层文件管理器拖入文件）</td></tr>`;
    countEl.textContent = `${entries.length} 项${selected.size ? `（已选 ${selected.size}）` : ''}`;
    statusEl.textContent = statusMsg || `当前位置: ${curPath}`;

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
        refreshSelectionClasses();
      });
      tr.addEventListener('dblclick', async () => {
        if (typ === 'dir') { curPath = p; selected.clear(); refresh(); }
        else if (curPath === '/Trash') {
          await window.osBridge.fs.restore(p);
          selected.clear();
          statusMsg = `已恢复 ${p.split('/').pop()}`;
          refresh();
        } else env.openFile('outer', p);
      });
      tr.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!selected.has(p)) { selected = new Set([p]); refreshSelectionClasses(); }
        env.showContextMenu(e.clientX, e.clientY, [
          curPath === '/Trash'
            ? { label: '还原文件', action: async () => { for (const sp of selected) await window.osBridge.fs.restore(sp); selected.clear(); statusMsg = '已恢复所选文件'; refresh(); } }
            : { label: '打开', action: () => typ === 'dir' ? (curPath = p, selected.clear(), refresh()) : env.openFile('outer', p) },
          ...(curPath === '/Trash' ? [] : [
            { label: '复制', action: () => { clipboard = { mode: 'copy', paths: [...selected] }; statusMsg = `已复制 ${selected.size} 项`; refresh(); } },
            { label: '重命名', action: () => doRename(p) },
          ]),
          curPath === '/Trash'
            ? { label: '永久删除', action: async () => { for (const sp of selected) await window.osBridge.fs.delete('outer', sp, true); selected.clear(); statusMsg = '已永久删除'; refresh(); } }
            : { label: '移入回收站', action: async () => { for (const sp of selected) await window.osBridge.fs.delete('outer', sp, false); selected.clear(); statusMsg = '已移入回收站'; refresh(); } },
          { label: '导出到本机…', action: () => window.osBridge.fs.exportHost('outer', p) },
        ]);
      });
      // Cross-layer drag start (for files outside /Trash)
      if (typ === 'file' && !isTrash) {
        tr.addEventListener('pointerdown', (e) => {
          if (e.button !== 0) return;
          env.beginFileDrag(e, 'outer', p, p.split('/').pop());
        });
      }
    });
  }

  function refreshSelectionClasses() {
    tbody.querySelectorAll('.files-item').forEach((tr) => {
      tr.classList.toggle('selected', selected.has(tr.getAttribute('data-file-path')));
    });
    countEl.textContent = `${entries.length} 项${selected.size ? `（已选 ${selected.size}）` : ''}`;
  }

  async function doRename(target) {
    const oldName = target.split('/').pop();
    const newName = await env.promptText('重命名', '输入新名称：', oldName);
    if (!newName || newName === oldName) return;
    const parent = target.split('/').slice(0, -1).join('/') || '/';
    const res = await window.osBridge.fs.rename('outer', target, (parent === '/' ? '/' : parent + '/') + newName);
    statusMsg = res.ok ? `已重命名为 ${newName}` : (res.error || '重命名失败');
    selected.clear();
    refresh();
  }

  body.querySelectorAll('.files-nav-btn').forEach((b) => {
    b.addEventListener('click', () => {
      curPath = b.getAttribute('data-file-path');
      selected.clear();
      statusMsg = '';
      refresh();
    });
  });
  body.querySelector('[data-role="up"]').addEventListener('click', () => {
    if (curPath === '/') return;
    curPath = curPath.split('/').slice(0, -1).join('/') || '/';
    selected.clear();
    refresh();
  });
  pathEl.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') { curPath = pathEl.value.trim() || '/'; selected.clear(); refresh(); }
  });
  body.querySelector('[data-testid="files-new-file"]').addEventListener('click', async () => {
    const name = await env.promptText('新建文件', '文件名（如 demo.txt / test.sys / book.sheet）：', '新建文件.txt');
    if (!name) return;
    const target = (curPath === '/' ? '/' : curPath + '/') + name;
    await window.osBridge.fs.write('outer', target, name.endsWith('.sheet') ? JSON.stringify({ format: 'nestedos-sheet-v1', title: name, cells: {} }, null, 2) : '');
    statusMsg = `已创建 ${name}`;
    refresh();
  });
  body.querySelector('[data-testid="files-new-folder"]').addEventListener('click', async () => {
    const name = await env.promptText('新建文件夹', '文件夹名称：', '新建文件夹');
    if (!name) return;
    await window.osBridge.fs.mkdir('outer', (curPath === '/' ? '/' : curPath + '/') + name);
    statusMsg = `已创建文件夹 ${name}`;
    refresh();
  });
  body.querySelector('[data-testid="files-open"]').addEventListener('click', () => {
    const first = [...selected][0];
    if (!first) return;
    const ent = entries.find((x) => x.path === first);
    if (ent && ent.type === 'dir') { curPath = first; selected.clear(); refresh(); }
    else env.openFile('outer', first);
  });
  body.querySelector('[data-testid="files-copy"]').addEventListener('click', () => {
    if (!selected.size) return;
    clipboard = { mode: 'copy', paths: [...selected] };
    statusMsg = `已复制 ${selected.size} 项`;
    refresh();
  });
  body.querySelector('[data-role="cut"]').addEventListener('click', () => {
    if (!selected.size) return;
    clipboard = { mode: 'cut', paths: [...selected] };
    statusMsg = `已剪切 ${selected.size} 项（粘贴后移动）`;
    refresh();
  });
  body.querySelector('[data-testid="files-paste"]').addEventListener('click', async () => {
    if (!clipboard) return;
    for (const sp of clipboard.paths) {
      const name = sp.split('/').pop();
      const dst = (curPath === '/' ? '/' : curPath + '/') + name;
      if (clipboard.mode === 'cut') await window.osBridge.fs.rename('outer', sp, dst);
      else await window.osBridge.fs.copy('outer', sp, dst);
    }
    if (clipboard.mode === 'cut') clipboard = null;
    statusMsg = '粘贴完成';
    refresh();
  });
  emptyTrashBtn.addEventListener('click', async () => {
    await window.osBridge.fs.emptyTrash();
    selected.clear();
    statusMsg = '回收站已清空';
    refresh();
  });
  body.querySelector('[data-role="rename"]').addEventListener('click', () => {
    const first = [...selected][0];
    if (first) doRename(first);
  });
  body.querySelector('[data-role="delete"]').addEventListener('click', async () => {
    if (!selected.size) return;
    for (const sp of selected) await window.osBridge.fs.delete('outer', sp, curPath === '/Trash');
    selected.clear();
    statusMsg = curPath === '/Trash' ? '已永久删除' : '已移入回收站';
    refresh();
  });
  restoreBtn.addEventListener('click', async () => {
    for (const sp of selected) await window.osBridge.fs.restore(sp);
    selected.clear();
    statusMsg = '已恢复所选文件';
    refresh();
  });
  body.querySelector('[data-role="export"]').addEventListener('click', () => {
    const first = [...selected][0];
    if (first) window.osBridge.fs.exportHost('outer', first);
  });
  body.querySelector('[data-role="import"]').addEventListener('click', async () => {
    const r = await window.osBridge.fs.importHost('outer', curPath);
    if (r && !r.ok && !r.canceled && env.toast) env.toast('导入失败', r.error || '未知错误');
    refresh();
  });

  refresh();
  return { refresh, update: () => {} };
}

// =========================================================================
// 2. Root Spreadsheet (outer) — formulas, dependency recalc, SUM, undo/redo, unsaved guard
// =========================================================================
export function mountSpreadsheet(body, win, env) {
  const sysId = 'outer';
  const wid = win.id;
  const ROWS = 24;
  const COLS = 10;

  let doc = null;
  let activeAddr = 'A1';
  let selAnchor = { c: 0, r: 0 };
  let selEnd = { c: 0, r: 0 };
  let editingAddr = null;
  let dragSelecting = false;

  body.innerHTML = `
    <div class="app-toolbar">
      <button class="btn btn-sm" data-role="new">新建</button>
      <button class="btn btn-sm" data-role="open">打开…</button>
      <button class="btn btn-sm btn-primary" data-testid="sheet-save" data-system-id="${sysId}" data-window-id="${wid}">保存</button>
      <button class="btn btn-sm" data-role="undo">撤销</button>
      <button class="btn btn-sm" data-role="redo">重做</button>
      <button class="btn btn-sm" data-role="copy">复制选区</button>
      <button class="btn btn-sm" data-role="paste">粘贴</button>
      <button class="btn btn-sm" data-role="bold"><b>B</b></button>
      <span class="mono" data-testid="sheet-filename" data-system-id="${sysId}" data-window-id="${wid}" style="margin-left:auto;font-size:11.5px;color:#475569"></span>
    </div>
    <div class="sheet-formula-bar">
      <div class="sheet-addr-box" data-role="addr">A1</div>
      <span style="color:#64748B;font-weight:700">fx</span>
      <input class="field-input mono" data-testid="sheet-formula" data-system-id="${sysId}" data-window-id="${wid}" style="flex:1" placeholder="输入数值、文字或公式 (如 =SUM(D2:D4))" />
      <button class="btn btn-sm" data-role="apply-fx">确定</button>
    </div>
    <div class="sheet-scroll">
      <table class="sheet-grid" data-testid="sheet-grid" data-system-id="${sysId}" data-window-id="${wid}"></table>
    </div>
    <div class="app-statusbar"><span data-role="msg">支持 + - * / ()、单元格/区域引用与 SUM</span><span data-role="ver" class="mono">v1</span></div>
  `;

  const grid = body.querySelector('[data-testid="sheet-grid"]');
  grid.addEventListener('mouseup', () => { dragSelecting = false; });
  const stopDragSel = () => { dragSelecting = false; };
  window.addEventListener('pointerup', stopDragSel);
  const formulaEl = body.querySelector('[data-testid="sheet-formula"]');
  const addrBox = body.querySelector('[data-role="addr"]');
  const fileEl = body.querySelector('[data-testid="sheet-filename"]');
  const msgEl = body.querySelector('[data-role="msg"]');
  const verEl = body.querySelector('[data-role="ver"]');

  const addrOf = (c, r) => colLetter(c) + (r + 1);
  const parsePos = (addr) => {
    const m = /^([A-Z]+)(\d+)$/.exec(addr);
    if (!m) return { c: 0, r: 0 };
    return { c: m[1].charCodeAt(0) - 65, r: parseInt(m[2], 10) - 1 };
  };

  function inRange(c, r) {
    const c1 = Math.min(selAnchor.c, selEnd.c), c2 = Math.max(selAnchor.c, selEnd.c);
    const r1 = Math.min(selAnchor.r, selEnd.r), r2 = Math.max(selAnchor.r, selEnd.r);
    return c >= c1 && c <= c2 && r >= r1 && r <= r2;
  }

  function updateSelectionClasses() {
    if (!doc) return;
    grid.querySelectorAll('.sheet-cell').forEach((td) => {
      const a = td.getAttribute('data-cell-address');
      const c = Number(td.getAttribute('data-c'));
      const r = Number(td.getAttribute('data-r'));
      td.classList.toggle('active', a === activeAddr);
      td.classList.toggle('in-range', inRange(c, r));
    });
    const actCell = (doc.cells && doc.cells[activeAddr]) || { raw: '' };
    addrBox.textContent = activeAddr;
    if (document.activeElement !== formulaEl) formulaEl.value = actCell.raw || '';
    msgEl.textContent = (doc.errors && doc.errors[activeAddr]) ? `错误: ${doc.errors[activeAddr]}` : (doc.dirty ? '有未保存的更改（实时数据已发布）' : '已保存');
  }

  function renderGrid() {
    if (!doc) return;
    fileEl.textContent = `${doc.filePath}${doc.dirty ? ' •' : ''}`;
    verEl.textContent = `v${doc.version}`;
    env.setWindowDirty(wid, Boolean(doc.dirty));
    env.setWindowTitle(wid, `电子表格 - ${doc.title}${doc.dirty ? ' •' : ''}`);

    let html = '<thead><tr><th class="corner"></th>';
    for (let c = 0; c < COLS; c++) html += `<th>${colLetter(c)}</th>`;
    html += '</tr></thead><tbody>';
    for (let r = 0; r < ROWS; r++) {
      html += `<tr><th class="row-hdr">${r + 1}</th>`;
      for (let c = 0; c < COLS; c++) {
        const a = addrOf(c, r);
        const cell = (doc.cells && doc.cells[a]) || { raw: '', format: {} };
        const disp = doc.computed && doc.computed[a] !== undefined ? doc.computed[a] : '';
        const err = doc.errors && doc.errors[a];
        const fmt = cell.format || {};
        const style = [
          fmt.bold ? 'font-weight:700' : '',
          fmt.align ? `text-align:${fmt.align}` : '',
          fmt.bg ? `background:${fmt.bg}` : '',
        ].filter(Boolean).join(';');
        const cls = ['sheet-cell', a === activeAddr ? 'active' : '', inRange(c, r) ? 'in-range' : '', err ? 'err' : ''].filter(Boolean).join(' ');
        html += `<td class="${cls}" data-testid="sheet-cell" data-system-id="${sysId}" data-window-id="${wid}" data-cell-address="${a}" data-c="${c}" data-r="${r}" style="${style}" title="${esc(err || cell.raw)}">${esc(disp)}</td>`;
      }
      html += '</tr>';
    }
    html += '</tbody>';
    grid.innerHTML = html;

    const actCell = (doc.cells && doc.cells[activeAddr]) || { raw: '' };
    addrBox.textContent = activeAddr;
    if (document.activeElement !== formulaEl) formulaEl.value = actCell.raw || '';
    msgEl.textContent = (doc.errors && doc.errors[activeAddr]) ? `错误: ${doc.errors[activeAddr]}` : (doc.dirty ? '有未保存的更改（实时数据已发布）' : '已保存');

    grid.querySelectorAll('.sheet-cell').forEach((td) => {
      const a = td.getAttribute('data-cell-address');
      const c = Number(td.getAttribute('data-c'));
      const r = Number(td.getAttribute('data-r'));
      td.addEventListener('mousedown', (e) => {
        if (editingAddr && editingAddr !== a) return;
        activeAddr = a;
        if (e.shiftKey) selEnd = { c, r };
        else { selAnchor = { c, r }; selEnd = { c, r }; dragSelecting = true; }
        updateSelectionClasses();
      });
      td.addEventListener('mouseenter', () => {
        if (dragSelecting && !editingAddr) {
          selEnd = { c, r };
          updateSelectionClasses();
        }
      });
      td.addEventListener('dblclick', () => startInlineEdit(a, td));
    });
  }

  function startInlineEdit(addr, td) {
    if (!doc) return;
    editingAddr = addr;
    const raw = (doc.cells && doc.cells[addr] && doc.cells[addr].raw) || '';
    td.innerHTML = `<input class="sheet-cell-editor" value="${esc(raw)}" />`;
    const inp = td.querySelector('input');
    inp.focus();
    inp.select();
    const finish = async (commit) => {
      if (!editingAddr) return;
      editingAddr = null;
      if (commit) await commitCell(addr, inp.value);
      else renderGrid();
    };
    inp.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        finish(true).then(() => {
          const p = parsePos(addr);
          activeAddr = addrOf(p.c, Math.min(ROWS - 1, p.r + 1));
          selAnchor = selEnd = parsePos(activeAddr);
          renderGrid();
        });
      } else if (e.key === 'Escape') {
        finish(false);
      }
    });
    inp.addEventListener('blur', () => finish(true));
  }

  async function commitCell(addr, raw) {
    if (!doc) return;
    const r = await window.osBridge.sheet.setCell(doc.docId, addr, raw);
    if (r && r.ok) {
      Object.assign(doc, r.doc);
      renderGrid();
    }
  }

  async function loadPath(filePath, createIfMissing = false) {
    const r = await window.osBridge.sheet.open(filePath, createIfMissing);
    if (!r.ok) { msgEl.textContent = r.error; return; }
    doc = r.doc;
    activeAddr = 'A1';
    selAnchor = selEnd = { c: 0, r: 0 };
    renderGrid();
  }

  async function guardUnsaved() {
    if (!doc || !doc.dirty) return true;
    const choice = await env.confirmUnsaved(doc.title);
    if (choice === 'cancel') return false;
    if (choice === 'save') {
      await window.osBridge.sheet.save(doc.docId);
      doc.dirty = false;
    }
    return true;
  }

  async function copySelection() {
    if (!doc) return;
    const c1 = Math.min(selAnchor.c, selEnd.c), c2 = Math.max(selAnchor.c, selEnd.c);
    const r1 = Math.min(selAnchor.r, selEnd.r), r2 = Math.max(selAnchor.r, selEnd.r);
    const lines = [];
    for (let r = r1; r <= r2; r++) {
      const cols = [];
      for (let c = c1; c <= c2; c++) {
        const a = addrOf(c, r);
        cols.push(doc.computed[a] !== undefined ? String(doc.computed[a]) : '');
      }
      lines.push(cols.join('\t'));
    }
    const text = lines.join('\n');
    await window.osBridge.outer.pushClipboard(text, 'spreadsheet');
    msgEl.textContent = `已复制选区（已写入剪贴板历史）: ${text.slice(0, 24)}`;
  }

  async function pasteSelection() {
    if (!doc) return;
    let text = '';
    try { text = await navigator.clipboard.readText(); } catch {}
    if (!text) return;
    const rows = text.replace(/\r/g, '').split('\n');
    const base = parsePos(activeAddr);
    const updates = [];
    rows.forEach((line, dr) => {
      line.split('\t').forEach((val, dc) => {
        if (base.r + dr < ROWS && base.c + dc < COLS) {
          updates.push({ addr: addrOf(base.c + dc, base.r + dr), raw: val });
        }
      });
    });
    const r = await window.osBridge.sheet.setBatch(doc.docId, updates);
    if (r.ok) { Object.assign(doc, r.doc); renderGrid(); }
  }

  // Formula bar
  formulaEl.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') {
      commitCell(activeAddr, formulaEl.value);
      formulaEl.blur();
    }
  });
  body.querySelector('[data-role="apply-fx"]').addEventListener('click', () => commitCell(activeAddr, formulaEl.value));
  body.querySelector('[data-testid="sheet-save"]').addEventListener('click', async () => {
    if (!doc) return;
    const r = await window.osBridge.sheet.save(doc.docId);
    if (r.ok) { doc.dirty = false; renderGrid(); msgEl.textContent = '已保存至 ' + doc.filePath; }
  });
  body.querySelector('[data-role="undo"]').addEventListener('click', async () => {
    if (!doc) return;
    const r = await window.osBridge.sheet.undo(doc.docId);
    if (r.ok) { Object.assign(doc, r.doc); renderGrid(); }
  });
  body.querySelector('[data-role="redo"]').addEventListener('click', async () => {
    if (!doc) return;
    const r = await window.osBridge.sheet.redo(doc.docId);
    if (r.ok) { Object.assign(doc, r.doc); renderGrid(); }
  });
  body.querySelector('[data-role="copy"]').addEventListener('click', copySelection);
  body.querySelector('[data-role="paste"]').addEventListener('click', pasteSelection);
  body.querySelector('[data-role="bold"]').addEventListener('click', async () => {
    if (!doc) return;
    const cur = doc.cells[activeAddr] || { raw: '', format: {} };
    const r = await window.osBridge.sheet.setCell(doc.docId, activeAddr, cur.raw, { bold: !cur.format.bold });
    if (r.ok) { Object.assign(doc, r.doc); renderGrid(); }
  });
  body.querySelector('[data-role="new"]').addEventListener('click', async () => {
    if (!(await guardUnsaved())) return;
    const name = await env.promptText('新建工作簿', '输入保存路径：', '/Documents/new-book.sheet');
    if (name) loadPath(name, true);
  });
  body.querySelector('[data-role="open"]').addEventListener('click', async () => {
    if (!(await guardUnsaved())) return;
    const p = await env.promptText('打开工作簿', '输入路径：', '/Demo/sample.sheet');
    if (p) loadPath(p, false);
  });

  // Keyboard shortcuts strictly when spreadsheet window is focused!
  body.addEventListener('keydown', (e) => {
    if (document.activeElement === formulaEl || editingAddr) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') { e.preventDefault(); copySelection(); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') { e.preventDefault(); pasteSelection(); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      body.querySelector(e.shiftKey ? '[data-role="redo"]' : '[data-role="undo"]').click();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      body.querySelector('[data-role="redo"]').click();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); body.querySelector('[data-testid="sheet-save"]').click(); }
    else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      commitCell(activeAddr, '');
    }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Tab') {
      e.preventDefault();
      const p = parsePos(activeAddr);
      if (e.key === 'ArrowDown') p.r = Math.min(ROWS - 1, p.r + 1);
      else if (e.key === 'ArrowUp') p.r = Math.max(0, p.r - 1);
      else if (e.key === 'ArrowLeft') p.c = Math.max(0, p.c - 1);
      else p.c = Math.min(COLS - 1, p.c + 1);
      activeAddr = addrOf(p.c, p.r);
      selAnchor = selEnd = p;
      renderGrid();
    } else if (e.key === 'Enter' || e.key === 'F2') {
      const td = grid.querySelector(`[data-cell-address="${activeAddr}"]`);
      if (td) startInlineEdit(activeAddr, td);
    } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const td = grid.querySelector(`[data-cell-address="${activeAddr}"]`);
      if (td) {
        startInlineEdit(activeAddr, td);
        const inp = td.querySelector('input');
        if (inp) inp.value = e.key;
      }
    }
  });
  body.tabIndex = -1;

  loadPath((win.meta && win.meta.path) || '/Demo/sample.sheet', true);

  return {
    beforeClose: async () => {
      const ok = await guardUnsaved();
      if (ok) {
        window.removeEventListener('pointerup', stopDragSel);
        if (doc) await window.osBridge.sheet.close(doc.docId);
      }
      return ok;
    },
    update: () => {},
  };
}

// =========================================================================
// 3. Text & Program Editor (shared by outer AND every subsystem!)
// =========================================================================
export function mountEditor(body, sysId, wid, meta, env) {
  let filePath = (meta && meta.path) || (sysId === 'outer' ? '/Documents/readme.txt' : '/programs/sum_calc.sys');
  let dirty = false;

  body.innerHTML = `
    <div class="app-toolbar">
      <input class="field-input mono" data-testid="editor-filename" data-system-id="${sysId}" data-window-id="${wid}" value="${esc(filePath)}" style="flex:1;min-width:120px" />
      <button class="btn btn-sm" data-role="load">载入</button>
      <button class="btn btn-sm btn-primary" data-testid="editor-save" data-system-id="${sysId}" data-window-id="${wid}">保存</button>
      ${sysId !== 'outer' ? `<button class="btn btn-sm" data-role="run">▶ 运行</button><button class="btn btn-sm" data-role="self-compile" title="使用当前编译器自编译 /system/compiler.sys">自编译</button>` : ''}
      <span class="badge badge-muted" data-role="dirty">已保存</span>
    </div>
    <div class="editor-wrap">
      <div class="editor-gutter" data-role="gutter">1</div>
      <textarea class="editor-textarea" data-testid="editor-text" data-system-id="${sysId}" data-window-id="${wid}" spellcheck="false"></textarea>
    </div>
    <div class="editor-console" data-role="console">所属系统: ${sysId} · 修改文件后点击“保存”${sysId === 'outer' ? '（编辑 /Subsystems/&lt;id&gt;/kernel.sys 后重启对应子系统生效）' : '（可运行 .sys 程序或自编译编译器）'}</div>
  `;

  const fileEl = body.querySelector('[data-testid="editor-filename"]');
  const textEl = body.querySelector('[data-testid="editor-text"]');
  const gutter = body.querySelector('[data-role="gutter"]');
  const dirtyEl = body.querySelector('[data-role="dirty"]');
  const conEl = body.querySelector('[data-role="console"]');

  function syncGutter() {
    const lines = textEl.value.split('\n').length;
    const nums = [];
    for (let i = 1; i <= lines; i++) nums.push(i);
    gutter.textContent = nums.join('\n');
    gutter.scrollTop = textEl.scrollTop;
  }

  async function load(p) {
    filePath = p || fileEl.value.trim();
    fileEl.value = filePath;
    const r = await window.osBridge.fs.read(sysId, filePath);
    if (!r.ok) {
      conEl.textContent = `读取失败: ${r.error}`;
      return;
    }
    textEl.value = r.content || '';
    dirty = false;
    dirtyEl.textContent = '已保存';
    dirtyEl.className = 'badge badge-ok';
    conEl.textContent = `已载入 ${sysId}:${filePath} (${(r.content || '').length} 字符)`;
    syncGutter();
  }

  textEl.addEventListener('input', () => {
    dirty = true;
    dirtyEl.textContent = '未保存';
    dirtyEl.className = 'badge badge-warn';
    syncGutter();
  });
  textEl.addEventListener('scroll', () => { gutter.scrollTop = textEl.scrollTop; });
  textEl.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      body.querySelector('[data-testid="editor-save"]').click();
    }
  });
  body.querySelector('[data-role="load"]').addEventListener('click', () => load(fileEl.value.trim()));
  body.querySelector('[data-testid="editor-save"]').addEventListener('click', async () => {
    filePath = fileEl.value.trim();
    const r = await window.osBridge.fs.write(sysId, filePath, textEl.value);
    if (r.ok) {
      dirty = false;
      dirtyEl.textContent = '已保存';
      dirtyEl.className = 'badge badge-ok';
      conEl.textContent = `已保存 ${sysId}:${filePath} (${textEl.value.length} 字符)`;
    } else {
      conEl.textContent = `保存失败: ${r.error}`;
    }
  });

  const runBtn = body.querySelector('[data-role="run"]');
  if (runBtn) {
    runBtn.addEventListener('click', async () => {
      filePath = fileEl.value.trim();
      if (dirty) await window.osBridge.fs.write(sysId, filePath, textEl.value);
      const name = filePath.split('/').pop();
      await window.osBridge.proc.spawn(sysId, filePath, name, [], { kind: 'user', quota: 12000 });
      conEl.textContent = `已启动进程: ${filePath}（前往进程管理器查看状态与输出）`;
    });
  }
  const compBtn = body.querySelector('[data-role="self-compile"]');
  if (compBtn) {
    compBtn.addEventListener('click', async () => {
      const target = fileEl.value.trim().endsWith('compiler.sys') ? fileEl.value.trim() : '/system/compiler.sys';
      if (dirty) await window.osBridge.fs.write(sysId, fileEl.value.trim(), textEl.value);
      await window.osBridge.proc.compileSelf(sysId, target);
      conEl.textContent = `已提交自编译请求: ${target}（新编译器将用于此后启动的程序）`;
    });
  }

  load(filePath);
  return { load, update: () => {} };
}

// =========================================================================
// 4. Task & Process Manager (shared by outer AND every subsystem!)
// =========================================================================
export function mountTasksManager(body, sysId, wid, env) {
  const isOuter = sysId === 'outer';

  body.innerHTML = `
    <div class="app-toolbar">
      <button class="btn btn-sm btn-primary" data-testid="system-new" data-system-id="${sysId}" data-window-id="${wid}">+ 新建直属子系统</button>
      <label style="font-size:11px;display:inline-flex;align-items:center;gap:4px">总预算
        <input class="field-input mono" data-testid="tasks-budget" data-system-id="${sysId}" data-window-id="${wid}" type="number" step="5000" style="width:82px" />
      </label>
      <label style="font-size:11px;display:inline-flex;align-items:center;gap:4px">内存(MB)
        <input class="field-input mono" data-testid="tasks-memory" data-system-id="${sysId}" data-window-id="${wid}" type="number" step="4" style="width:54px" />
      </label>
      <label style="font-size:11px;display:inline-flex;align-items:center;gap:4px">存储(MB)
        <input class="field-input mono" data-testid="tasks-storage" data-system-id="${sysId}" data-window-id="${wid}" type="number" step="4" style="width:54px" />
      </label>
      <label style="font-size:11px;display:inline-flex;align-items:center;gap:4px">进程上限
        <input class="field-input mono" data-role="max-procs" type="number" step="4" min="4" max="128" style="width:48px" />
      </label>
      <button class="btn btn-sm" data-role="apply-quotas">应用配额</button>
      ${!isOuter ? `<button class="btn btn-sm" data-role="import-snap">导入快照并分叉…</button>` : `<button class="btn btn-sm" data-role="import-snap">导入快照到根系统…</button>`}
    </div>
    <div class="tasks-body">
      <div class="quota-grid" data-role="meters"></div>
      <div style="font-weight:700;font-size:12px">直属子系统承载进程</div>
      <table class="data-table" data-role="children-table">
        <thead><tr><th>实例</th><th>状态 / 时间</th><th>内核 / 子工作</th><th>拨付上限</th><th>操作</th></tr></thead>
        <tbody data-role="children-body"></tbody>
      </table>
      ${isOuter ? `
        <div style="font-weight:700;font-size:12px">浏览器网页视图（由 Chromium 独立运行，不计入逻辑执行预算）</div>
        <table class="data-table"><thead><tr><th>标签</th><th>地址</th><th>状态</th><th style="width:62px">操作</th></tr></thead><tbody data-role="browsers-body"></tbody></table>
      ` : `
        <div style="display:flex;justify-content:space-between;align-items:center">
          <span style="font-weight:700;font-size:12px">本系统进程表（内核调度 · 策略: <span data-role="sched-mode">—</span> · 编译器: <span data-role="comp-tag">—</span>）</span>
          <button class="btn btn-sm" data-role="spawn-busy">启动持续计算 (busy_loop)</button>
        </div>
        <table class="data-table">
          <thead><tr><th>PID</th><th>名称 / 程序 / 输出</th><th>状态</th><th>本步/累计/剩余</th><th>额度上限</th><th>内存</th><th>消息</th><th>操作</th></tr></thead>
          <tbody data-role="procs-body"></tbody>
        </table>
        <div style="font-weight:700;font-size:12px">内核与程序输出日志</div>
        <div class="editor-console" data-role="logs" style="max-height:110px;border-radius:6px"></div>
      `}
    </div>
  `;

  const budgetInp = body.querySelector('[data-testid="tasks-budget"]');
  const memInp = body.querySelector('[data-testid="tasks-memory"]');
  const stoInp = body.querySelector('[data-testid="tasks-storage"]');
  const maxProcsInp = body.querySelector('[data-role="max-procs"]');
  [budgetInp, memInp, stoInp, maxProcsInp].forEach((el) => el && el.addEventListener('keydown', (e) => e.stopPropagation()));
  const metersEl = body.querySelector('[data-role="meters"]');
  const chBody = body.querySelector('[data-role="children-body"]');
  const brBody = body.querySelector('[data-role="browsers-body"]');
  const prBody = body.querySelector('[data-role="procs-body"]');
  const logsEl = body.querySelector('[data-role="logs"]');
  const schedEl = body.querySelector('[data-role="sched-mode"]');
  const compEl = body.querySelector('[data-role="comp-tag"]');

  body.querySelector('[data-testid="system-new"]').addEventListener('click', () => {
    env.createSubsystem(sysId);
  });
  body.querySelector('[data-role="apply-quotas"]').addEventListener('click', async () => {
    if (isOuter) {
      await window.osBridge.outer.setBudget(Number(budgetInp.value));
      await window.osBridge.outer.setQuotas({
        memQuota: Number(memInp.value) * 1048576,
        storageQuota: Number(stoInp.value) * 1048576,
        maxProcs: Number(maxProcsInp.value) || 64,
      });
    } else {
      await window.osBridge.sys.budget(sysId, Number(budgetInp.value));
      await window.osBridge.sys.quotas(sysId, {
        memQuota: Number(memInp.value) * 1048576,
        storageQuota: Number(stoInp.value) * 1048576,
        maxProcs: Number(maxProcsInp.value) || 48,
      });
    }
  });
  body.querySelector('[data-role="import-snap"]').addEventListener('click', async () => {
    const res = await window.osBridge.fs.importHost(sysId, '/Documents');
    if (res && res.ok) {
      const f = await window.osBridge.snap.fork(sysId, sysId, res.dstPath);
      if (f && f.ok) {
        if (env.toast) env.toast('快照导入并分叉成功', `已启动 ${f.sysId}`);
        if (env.openSubsystemWindow) env.openSubsystemWindow(sysId, f.sysId);
      } else if (env.toast) {
        env.toast('快照导入失败', (f && f.error) || '文件格式不兼容');
      }
    }
  });
  const busyBtn = body.querySelector('[data-role="spawn-busy"]');
  if (busyBtn) {
    busyBtn.addEventListener('click', () => {
      window.osBridge.proc.spawn(sysId, '/programs/busy_loop.sys', '持续计算', [], { kind: 'user', quota: 20000, priority: 2 });
    });
  }

  let lastChildrenSig = '';
  let lastProcsSig = '';
  let lastBrowsersSig = '';
  let lastMeterUpdate = 0;

  function update(osState) {
    if (!osState) return;
    const node = isOuter ? osState.outer : osState.systems.find((s) => s.id === sysId);
    if (!node) return;

    const stats = isOuter ? node.lastStats : node.stats;
    if (document.activeElement !== budgetInp) budgetInp.value = String(node.totalBudget || 0);
    if (document.activeElement !== memInp) memInp.value = String(Math.round((node.memQuota || 0) / 1048576));
    if (document.activeElement !== stoInp) stoInp.value = String(Math.round((node.storageQuota || 0) / 1048576));
    if (maxProcsInp && document.activeElement !== maxProcsInp) maxProcsInp.value = String(node.maxProcs || 48);

    const nowMs = performance.now();
    if (nowMs - lastMeterUpdate >= 200 || lastMeterUpdate === 0) {
      lastMeterUpdate = nowMs;
      const usedPct = stats.granted ? Math.min(100, (stats.tickUsed / stats.granted) * 100) : 0;
      const memPct = node.memQuota ? Math.min(100, ((node.memUsed || 0) / node.memQuota) * 100) : 0;
      const stoPct = node.storageQuota ? Math.min(100, ((node.storageUsed || 0) / node.storageQuota) * 100) : 0;

      metersEl.innerHTML = `
        <div class="quota-card"><div class="quota-label">本步总预算使用 (ops)</div><div class="quota-val mono">${stats.tickUsed} / ${stats.granted}</div><div class="meter-bar"><div class="meter-fill" style="width:${usedPct.toFixed(1)}%"></div></div></div>
        <div class="quota-card"><div class="quota-label">内核自身 / 用户 / 子承载</div><div class="quota-val mono" style="font-size:11.5px">${stats.kernelSelfOps} / ${stats.userOps} / ${stats.childOps}</div></div>
        <div class="quota-card"><div class="quota-label">内存占用</div><div class="quota-val mono">${fmtBytes(node.memUsed || 0)} / ${fmtBytes(node.memQuota)}</div><div class="meter-bar"><div class="meter-fill" style="width:${memPct.toFixed(1)}%;background:#0D9488"></div></div></div>
        <div class="quota-card"><div class="quota-label">存储占用</div><div class="quota-val mono">${fmtBytes(node.storageUsed || 0)} / ${fmtBytes(node.storageQuota)}</div><div class="meter-bar"><div class="meter-fill" style="width:${stoPct.toFixed(1)}%;background:#D97706"></div></div></div>
      `;
    }

    const children = osState.systems.filter((s) => s.parentId === sysId);
    const chSig = children.map((c) => `${c.id}:${c.status}:${c.paused}:${c.effectivelyPaused}`).join('|');
    const editingChildGrant = document.activeElement && chBody.contains(document.activeElement) && document.activeElement.tagName === 'INPUT';
    if (chSig !== lastChildrenSig && !editingChildGrant) {
      lastChildrenSig = chSig;
      chBody.innerHTML = children.map((c) => `
      <tr data-cid-row="${esc(c.id)}">
        <td><strong>${esc(c.id)}</strong><div style="font-size:10.5px;color:#64748B">L${c.depth} · ${esc(c.name)}</div></td>
        <td>
          <span class="badge ${c.status === 'error' ? 'badge-danger' : (c.effectivelyPaused ? 'badge-warn' : 'badge-ok')}" data-cbadge="${esc(c.id)}">${c.status === 'error' ? '内核错误' : (c.effectivelyPaused ? '已暂停' : '运行中')}</span>
          <div class="mono" style="font-size:10.5px" data-ctime="${esc(c.id)}">${(c.virtualTime / 1000).toFixed(2)}s · ${c.timeRate}x</div>
        </td>
        <td class="mono" style="font-size:10.5px" data-cops="${esc(c.id)}">内核 ${c.stats.kernelSelfOps}<br/>内部 ${c.stats.userOps + c.stats.childOps}</td>
        <td><input class="field-input mono" data-testid="tasks-grant" data-system-id="${sysId}" data-window-id="${wid}" data-target-system-id="${c.id}" type="number" step="5000" value="${c.grant.budgetGrant}" style="width:74px" /></td>
        <td>
          <div style="display:flex;gap:3px;flex-wrap:wrap">
            <button class="btn btn-sm" data-act="${c.paused ? 'resume' : 'pause'}" data-testid="${c.paused ? 'system-resume' : 'system-pause'}" data-system-id="${sysId}" data-window-id="${wid}" data-target-system-id="${c.id}">${c.paused ? '继续' : '暂停'}</button>
            <button class="btn btn-sm" data-act="step" data-cid="${c.id}">单步</button>
            <button class="btn btn-sm" data-act="restart" data-testid="system-restart" data-system-id="${sysId}" data-window-id="${wid}" data-target-system-id="${c.id}">重启</button>
            <button class="btn btn-sm" data-act="kernel" data-testid="kernel-open" data-system-id="${sysId}" data-window-id="${wid}" data-target-system-id="${c.id}">内核</button>
            <button class="btn btn-sm" data-act="snap" data-cid="${c.id}">快照</button>
            <button class="btn btn-sm" data-act="fork" data-cid="${c.id}">分叉</button>
            <button class="btn btn-sm btn-danger" data-act="stop" data-cid="${c.id}">停止</button>
          </div>
        </td>
      </tr>
    `).join('') || `<tr><td colspan="5" style="text-align:center;color:#94A3B8;padding:12px">暂无直属子系统</td></tr>`;

      chBody.querySelectorAll('[data-testid="tasks-grant"]').forEach((inp) => {
        inp.addEventListener('keydown', (e) => e.stopPropagation());
        inp.addEventListener('change', () => {
          window.osBridge.sys.childGrant(sysId, inp.getAttribute('data-target-system-id'), { budgetGrant: Number(inp.value) });
        });
      });
      chBody.querySelectorAll('button').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const cid = btn.getAttribute('data-target-system-id') || btn.getAttribute('data-cid');
          const act = btn.getAttribute('data-act');
          if (act === 'pause') window.osBridge.sys.pause(cid);
          else if (act === 'resume') window.osBridge.sys.resume(cid);
          else if (act === 'step') window.osBridge.sys.step(cid);
          else if (act === 'restart') window.osBridge.sys.restart(cid);
          else if (act === 'kernel') env.openKernelEditor(sysId, cid);
          else if (act === 'snap') {
            const r = await window.osBridge.snap.create(cid);
            if (r.ok) env.toast('快照已保存', `${cid} → ${sysId}:${r.path}`);
          } else if (act === 'fork') {
            const s = await window.osBridge.snap.create(cid);
            if (s.ok) {
              const f = await window.osBridge.snap.fork(sysId, sysId, s.path);
              if (f && f.ok && env.openSubsystemWindow) env.openSubsystemWindow(sysId, f.sysId);
            }
          } else if (act === 'stop') {
            const ok = await env.confirmStop(cid);
            if (ok) window.osBridge.sys.stop(cid);
          }
        });
      });
    } else {
      // Lightweight in-place text refresh (zero DOM thrashing — buttons & inputs stay rock solid!)
      for (const c of children) {
        const te = chBody.querySelector(`[data-ctime="${c.id}"]`);
        if (te) te.textContent = `${(c.virtualTime / 1000).toFixed(2)}s · ${c.timeRate}x`;
        const oe = chBody.querySelector(`[data-cops="${c.id}"]`);
        if (oe) oe.innerHTML = `内核 ${c.stats.kernelSelfOps}<br/>内部 ${c.stats.userOps + c.stats.childOps}`;
        const ge = chBody.querySelector(`[data-testid="tasks-grant"][data-target-system-id="${c.id}"]`);
        if (ge && document.activeElement !== ge) ge.value = String(c.grant.budgetGrant);
      }
    }

    if (isOuter && brBody) {
      const bList = osState.browsers || [];
      const bSig = bList.map((b) => `${b.tabId}:${b.title}:${b.url}:${b.loadState}`).join('|');
      if (bSig !== lastBrowsersSig) {
        lastBrowsersSig = bSig;
        brBody.innerHTML = bList.map((b) => `
          <tr>
            <td>${esc(b.title || '新标签页')}</td>
            <td class="mono" style="font-size:10.5px">${esc(b.url || '—')}</td>
            <td><span class="badge badge-info">${esc(b.loadState)}</span></td>
            <td><button class="btn btn-sm btn-danger" data-close-tab="${esc(b.tabId)}">结束</button></td>
          </tr>
        `).join('') || `<tr><td colspan="4" style="text-align:center;color:#94A3B8;padding:10px">暂无打开的网页视图</td></tr>`;
        brBody.querySelectorAll('[data-close-tab]').forEach((btn) => {
          btn.addEventListener('click', () => window.osBridge.browser.closeTab(btn.getAttribute('data-close-tab')));
        });
      }
    }

    if (!isOuter && prBody) {
      schedEl.textContent = node.scheduler || 'round-robin';
      compEl.textContent = node.compilerTag || 'sys-compiler-v1';
      const pList = (node.procs || []).slice().reverse();
      const pSig = pList.map((p) => `${p.pid}:${p.status}:${Boolean(p.error)}`).join('|');
      const editingQuota = document.activeElement && prBody.contains(document.activeElement) && document.activeElement.tagName === 'INPUT';
      if (pSig !== lastProcsSig && !editingQuota) {
        lastProcsSig = pSig;
        prBody.innerHTML = pList.map((p) => {
          const lastOut = p.output && p.output.length ? p.output[p.output.length - 1].text : '';
          return `
          <tr>
            <td class="mono">${esc(p.pid)}</td>
            <td>
              <strong>${esc(p.name)}</strong>
              <div class="mono" style="font-size:10px;color:#64748B">${esc(p.program)}</div>
              <div class="mono" style="font-size:10px;color:#0F766E" data-pout="${esc(p.pid)}">${lastOut ? '输出: ' + esc(lastOut.slice(0, 60)) : ''}</div>
              ${p.error ? `<div style="color:#DC2626;font-size:10.5px">错误: ${esc(p.error.message || p.error)}</div>` : ''}
            </td>
            <td><span class="badge ${p.status === 'error' ? 'badge-danger' : (p.status === 'suspended' ? 'badge-warn' : (p.status === 'exited' ? 'badge-muted' : 'badge-ok'))}">${esc(p.status)}</span></td>
            <td class="mono" style="font-size:10.5px" data-pwork="${esc(p.pid)}">${p.usedThisTick} / ${p.workDone} / ${p.workRemaining}</td>
            <td><input class="field-input mono" data-pquota="${esc(p.pid)}" type="number" step="1000" value="${p.quota || 0}" style="width:64px;height:21px;font-size:10.5px" /></td>
            <td class="mono" style="font-size:10.5px" data-pmem="${esc(p.pid)}">${fmtBytes(p.memBytes)}</td>
            <td class="mono" style="font-size:10.5px" data-pmsg="${esc(p.pid)}">${p.inboxLen || 0}</td>
            <td>
              ${p.status !== 'exited' && p.status !== 'error' ? `
                <button class="btn btn-sm" data-pact="${p.status === 'suspended' ? 'resume' : 'suspend'}" data-pid="${esc(p.pid)}">${p.status === 'suspended' ? '继续' : '挂起'}</button>
                <button class="btn btn-sm btn-danger" data-pact="kill" data-pid="${esc(p.pid)}">结束</button>
              ` : '—'}
            </td>
          </tr>`;
        }).join('');
        prBody.querySelectorAll('[data-pquota]').forEach((inp) => {
          inp.addEventListener('keydown', (e) => e.stopPropagation());
          inp.addEventListener('change', () => window.osBridge.proc.quota(sysId, inp.getAttribute('data-pquota'), Number(inp.value)));
        });
        prBody.querySelectorAll('button').forEach((btn) => {
          btn.addEventListener('click', () => {
            const pid = btn.getAttribute('data-pid');
            const act = btn.getAttribute('data-pact');
            if (act === 'suspend') window.osBridge.proc.suspend(sysId, pid);
            else if (act === 'resume') window.osBridge.proc.resume(sysId, pid);
            else if (act === 'kill') window.osBridge.proc.kill(sysId, pid);
          });
        });
      } else {
        for (const p of pList) {
          const we = prBody.querySelector(`[data-pwork="${p.pid}"]`);
          if (we) we.textContent = `${p.usedThisTick} / ${p.workDone} / ${p.workRemaining}`;
          const me = prBody.querySelector(`[data-pmem="${p.pid}"]`);
          if (me) me.textContent = fmtBytes(p.memBytes);
          const mge = prBody.querySelector(`[data-pmsg="${p.pid}"]`);
          if (mge) mge.textContent = String(p.inboxLen || 0);
          const oe = prBody.querySelector(`[data-pout="${p.pid}"]`);
          if (oe) {
            const lastOut = p.output && p.output.length ? p.output[p.output.length - 1].text : '';
            oe.textContent = lastOut ? '输出: ' + lastOut.slice(0, 60) : '';
          }
          const qe = prBody.querySelector(`[data-pquota="${p.pid}"]`);
          if (qe && document.activeElement !== qe) qe.value = String(p.quota || 0);
        }
      }
      if (logsEl) {
        const logTxt = (node.logs || []).slice(-18).map((l) => `[${(l.t / 1000).toFixed(2)}s #${l.pid}] ${l.msg}`).join('\n') || '暂无日志输出';
        if (logsEl.textContent !== logTxt) logsEl.textContent = logTxt;
      }
    }
  }

  return { update };
}

// =========================================================================
// 5. Settings (outer)
// =========================================================================
const WALLPAPERS = [
  ['outer-dawn.png', '高山晨曦湖畔'],
  ['outer-meadow.png', '金色梯田草甸'],
  ['outer-harbor.png', '静谧暮色海港'],
  ['outer-peaks.png', '云海雾石英峰'],
];
const ACCENTS = [
  ['#3B6CF6', '晴空蓝'],
  ['#0D9488', '青黛绿'],
  ['#D97706', '琥珀金'],
  ['#7C3AED', '皇家紫'],
  ['#E11D48', '绯红'],
];
const SCALES = [0.85, 1.0, 1.15, 1.25];

export function mountSettings(body, win) {
  const sysId = 'outer';
  const wid = win.id;
  body.innerHTML = `
    <div class="settings-body">
      <div class="widget-card">
        <div class="widget-card-title">系统名称</div>
        <div style="display:flex;gap:8px">
          <input class="field-input" data-role="name" style="flex:1" />
          <button class="btn btn-primary btn-sm" data-role="save-name">应用</button>
        </div>
      </div>
      <div class="widget-card">
        <div class="widget-card-title">桌面壁纸（全部自制风景图）</div>
        <div class="wp-grid">
          ${WALLPAPERS.map(([f, lbl]) => `
            <div class="wp-option" data-testid="settings-wallpaper" data-system-id="${sysId}" data-window-id="${wid}" data-value="${f}" style="background-image:url('../../assets/wallpapers/${f}')"><span>${lbl}</span></div>
          `).join('')}
        </div>
      </div>
      <div class="widget-card">
        <div class="widget-card-title">强调色</div>
        <div class="accent-row">
          ${ACCENTS.map(([hex, lbl]) => `
            <button class="accent-swatch" data-testid="settings-accent" data-system-id="${sysId}" data-window-id="${wid}" data-value="${hex}" title="${lbl}" style="background:${hex}"></button>
          `).join('')}
        </div>
      </div>
      <div class="widget-card">
        <div class="widget-card-title">界面缩放（缩放后坐标命中与窗口拖动保持准确）</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          ${SCALES.map((sc) => `
            <button class="btn" data-testid="settings-scale" data-system-id="${sysId}" data-window-id="${wid}" data-value="${sc}">${Math.round(sc * 100)}%</button>
          `).join('')}
        </div>
      </div>
      <div class="widget-card">
        <div class="widget-card-title">通知免打扰（与快捷设置同步）</div>
        <label style="display:flex;align-items:center;gap:8px;font-size:12px">
          <input type="checkbox" data-role="dnd" /> 开启免打扰（静默通知弹窗，仍记录到通知中心）
        </label>
      </div>
    </div>
  `;

  const nameEl = body.querySelector('[data-role="name"]');
  const dndEl = body.querySelector('[data-role="dnd"]');
  body.querySelector('[data-role="save-name"]').addEventListener('click', () => {
    window.osBridge.outer.updateSettings({ systemName: nameEl.value.trim() || '层域根系统' });
  });
  body.querySelectorAll('[data-testid="settings-wallpaper"]').forEach((el) => {
    el.addEventListener('click', () => window.osBridge.outer.updateSettings({ wallpaper: el.getAttribute('data-value') }));
  });
  body.querySelectorAll('[data-testid="settings-accent"]').forEach((el) => {
    el.addEventListener('click', () => window.osBridge.outer.updateSettings({ accent: el.getAttribute('data-value') }));
  });
  body.querySelectorAll('[data-testid="settings-scale"]').forEach((el) => {
    el.addEventListener('click', () => window.osBridge.outer.updateSettings({ scale: Number(el.getAttribute('data-value')) }));
  });
  dndEl.addEventListener('change', () => window.osBridge.outer.updateSettings({ dnd: dndEl.checked }));

  function update(osState) {
    if (!osState) return;
    const s = osState.outer.settings;
    if (document.activeElement !== nameEl) nameEl.value = s.systemName;
    dndEl.checked = Boolean(s.dnd);
    body.querySelectorAll('[data-testid="settings-wallpaper"]').forEach((el) => el.classList.toggle('active', el.getAttribute('data-value') === s.wallpaper));
    body.querySelectorAll('[data-testid="settings-accent"]').forEach((el) => el.classList.toggle('active', el.getAttribute('data-value') === s.accent));
    body.querySelectorAll('[data-testid="settings-scale"]').forEach((el) => el.classList.toggle('btn-primary', Math.abs(Number(el.getAttribute('data-value')) - s.scale) < 0.01));
  }
  return { update };
}

// =========================================================================
// 6. Chromium Browser (outer) — offscreen WebContents painted on <canvas>
// =========================================================================
export function mountBrowser(body, win, env) {
  const sysId = 'outer';
  const wid = win.id;
  let activeTabId = null;
  let tabList = [];
  const canvasFrames = new Map(); // tabId -> { bitmap, w, h }

  body.innerHTML = `
    <div class="browser-tabs" data-role="tabs"></div>
    <div class="app-toolbar" style="background:#FFFFFF">
      <button class="btn btn-sm btn-icon" data-testid="browser-back" data-system-id="${sysId}" data-window-id="${wid}" title="后退">←</button>
      <button class="btn btn-sm btn-icon" data-testid="browser-forward" data-system-id="${sysId}" data-window-id="${wid}" title="前进">→</button>
      <button class="btn btn-sm btn-icon" data-testid="browser-reload" data-system-id="${sysId}" data-window-id="${wid}" title="刷新">↻</button>
      <button class="btn btn-sm btn-icon" data-role="stop" title="停止加载" style="display:none">■</button>
      <input class="field-input" data-testid="browser-address" data-system-id="${sysId}" data-window-id="${wid}" style="flex:1;min-width:120px" placeholder="输入网址或搜索词（如 https://www.bilibili.com）" />
      <button class="btn btn-sm btn-primary" data-testid="browser-go" data-system-id="${sysId}" data-window-id="${wid}">前往</button>
      <button class="btn btn-sm" data-role="mute" title="静音切换">静音</button>
    </div>
    <div style="height:2px;background:#E2E8F0;overflow:hidden;flex-shrink:0"><div data-role="prog" class="browser-progress" style="display:none"></div></div>
    <div class="browser-viewport" data-role="viewport">
      <canvas class="browser-canvas" data-role="canvas" tabindex="0"></canvas>
      <div class="browser-empty" data-role="empty">
        <div style="font-size:15px;font-weight:700;color:#0F172A">Chromium 真实网页浏览器</div>
        <div style="font-size:12px;color:#64748B;max-width:340px">本视图由独立沙盒 Chromium 内核渲染，支持多标签、搜索、滚动与公开视频播放，并完全服从桌面窗口遮挡与裁剪。</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn btn-primary" data-quick="https://www.bilibili.com">打开 bilibili</button>
          <button class="btn" data-quick="https://www.baidu.com">百度搜索</button>
          <button class="btn" data-quick="https://example.com">Example.com</button>
        </div>
      </div>
      <div class="browser-error-overlay" data-role="err" style="display:none">
        <div style="font-size:14px;font-weight:700;color:#B91C1C">网页加载失败</div>
        <div data-role="err-text" style="font-size:12px;color:#475569"></div>
        <button class="btn btn-primary" data-role="retry">重试加载</button>
      </div>
    </div>
  `;

  const tabsBar = body.querySelector('[data-role="tabs"]');
  const addrEl = body.querySelector('[data-testid="browser-address"]');
  const progEl = body.querySelector('[data-role="prog"]');
  const viewport = body.querySelector('[data-role="viewport"]');
  const canvas = body.querySelector('[data-role="canvas"]');
  const emptyEl = body.querySelector('[data-role="empty"]');
  const errEl = body.querySelector('[data-role="err"]');
  const errText = body.querySelector('[data-role="err-text"]');
  const muteBtn = body.querySelector('[data-role="mute"]');

  function activeTab() {
    return tabList.find((t) => t.tabId === activeTabId) || tabList[0] || null;
  }

  function resizeActiveTab() {
    const t = activeTab();
    if (!t) return;
    const w = Math.round(viewport.clientWidth);
    const h = Math.round(viewport.clientHeight);
    if (w > 40 && h > 40) {
      window.osBridge.browser.resize(t.tabId, w, h);
    }
  }

  const ro = new ResizeObserver(() => resizeActiveTab());
  ro.observe(viewport);

  let lastTabsSig = '';
  function renderTabs(list) {
    tabList = (list || []).filter((t) => t.windowId === wid);
    if (!tabList.find((t) => t.tabId === activeTabId)) {
      activeTabId = tabList.length ? tabList[0].tabId : null;
    }
    const tSig = tabList.map((t) => `${t.tabId}:${t.tabId === activeTabId ? 1 : 0}:${t.title}`).join('|');
    if (tSig !== lastTabsSig) {
      lastTabsSig = tSig;
      const html = tabList.map((t) => `
      <div class="browser-tab ${t.tabId === activeTabId ? 'active' : ''}" data-testid="browser-tab" data-system-id="${sysId}" data-window-id="${wid}" data-tab-id="${t.tabId}">
        <span class="browser-tab-title">${esc(t.title || t.url || '新标签页')}</span>
        <button class="browser-tab-close" data-testid="browser-close-tab" data-system-id="${sysId}" data-window-id="${wid}" data-tab-id="${t.tabId}" aria-label="关闭标签">×</button>
      </div>
    `).join('') + `<button class="btn btn-sm btn-ghost" data-testid="browser-new-tab" data-system-id="${sysId}" data-window-id="${wid}" style="height:26px;margin-bottom:2px">+</button>`;
      tabsBar.innerHTML = html;

      tabsBar.querySelectorAll('.browser-tab').forEach((el) => {
        const tid = el.getAttribute('data-tab-id');
        el.addEventListener('click', (e) => {
          if (e.target.closest('.browser-tab-close')) return;
          activeTabId = tid;
          syncActiveUI();
          drawCurrentFrame();
          resizeActiveTab();
          renderTabs(tabList);
        });
      });
      tabsBar.querySelectorAll('.browser-tab-close').forEach((btn) => {
        btn.addEventListener('click', async (e) => {
          e.stopPropagation();
          await window.osBridge.browser.closeTab(btn.getAttribute('data-tab-id'));
        });
      });
      const newBtn = tabsBar.querySelector('[data-testid="browser-new-tab"]');
      if (newBtn) {
        newBtn.addEventListener('click', async () => {
          const nt = await window.osBridge.browser.newTab(wid, '');
          activeTabId = nt.tabId;
        });
      }
    }
    syncActiveUI();
  }

  function syncActiveUI() {
    const t = activeTab();
    if (!t) {
      emptyEl.style.display = 'flex';
      errEl.style.display = 'none';
      progEl.style.display = 'none';
      return;
    }
    if (document.activeElement !== addrEl) addrEl.value = t.url || '';
    progEl.style.display = t.loadState === 'loading' ? 'block' : 'none';
    const stopBtn = body.querySelector('[data-role="stop"]');
    const relBtn = body.querySelector('[data-testid="browser-reload"]');
    if (stopBtn && relBtn) {
      stopBtn.style.display = t.loadState === 'loading' ? 'inline-flex' : 'none';
      relBtn.style.display = t.loadState === 'loading' ? 'none' : 'inline-flex';
    }
    emptyEl.style.display = (!t.url || t.loadState === 'idle') ? 'flex' : 'none';
    if (t.loadState === 'error') {
      errEl.style.display = 'flex';
      errText.textContent = t.error || '网络连接异常';
    } else {
      errEl.style.display = 'none';
    }
    muteBtn.textContent = t.muted ? '已静音' : '声音';
    body.querySelector('[data-testid="browser-back"]').disabled = !t.canGoBack;
    body.querySelector('[data-testid="browser-forward"]').disabled = !t.canGoForward;
  }

  async function drawCurrentFrame() {
    const t = activeTab();
    if (!t) return;
    const f = canvasFrames.get(t.tabId);
    if (!f) return;
    if (canvas.width !== f.w || canvas.height !== f.h) {
      canvas.width = f.w;
      canvas.height = f.h;
    }
    const ctx = canvas.getContext('2d');
    if (ctx) ctx.drawImage(f.bitmap, 0, 0, f.w, f.h);
  }

  async function handleFrame(frame) {
    if (!tabList.some((t) => t.tabId === frame.tabId)) return;
    try {
      const blob = new Blob([frame.data], { type: 'image/jpeg' });
      const bmp = await createImageBitmap(blob);
      const prev = canvasFrames.get(frame.tabId);
      if (prev && prev.bitmap && prev.bitmap.close) prev.bitmap.close();
      canvasFrames.set(frame.tabId, { bitmap: bmp, w: frame.width, h: frame.height });
      if (frame.tabId === activeTabId) drawCurrentFrame();
    } catch {}
  }

  // Forward pointer, wheel, keyboard, IME & paste inputs accurately to offscreen Chromium (scale-safe!)
  const mapCoords = (e) => {
    const r = canvas.getBoundingClientRect();
    const targetW = canvas.width || viewport.clientWidth || r.width || 1;
    const targetH = canvas.height || viewport.clientHeight || r.height || 1;
    return {
      x: Math.round(((e.clientX - r.left) / Math.max(1, r.width)) * targetW),
      y: Math.round(((e.clientY - r.top) / Math.max(1, r.height)) * targetH),
    };
  };
  const getMods = (e) => {
    const m = [];
    if (e.shiftKey) m.push('shift');
    if (e.ctrlKey) m.push('control');
    if (e.altKey) m.push('alt');
    if (e.metaKey) m.push('meta');
    return m;
  };
  canvas.addEventListener('pointerdown', (e) => {
    const t = activeTab();
    if (!t) return;
    canvas.focus();
    const { x, y } = mapCoords(e);
    const btn = e.button === 2 ? 'right' : (e.button === 1 ? 'middle' : 'left');
    window.osBridge.browser.sendInput(t.tabId, { type: 'mouseDown', x, y, button: btn, clickCount: e.detail || 1, modifiers: getMods(e) });
  });
  canvas.addEventListener('pointerup', (e) => {
    const t = activeTab();
    if (!t) return;
    const { x, y } = mapCoords(e);
    const btn = e.button === 2 ? 'right' : (e.button === 1 ? 'middle' : 'left');
    window.osBridge.browser.sendInput(t.tabId, { type: 'mouseUp', x, y, button: btn, clickCount: e.detail || 1, modifiers: getMods(e) });
  });
  canvas.addEventListener('pointermove', (e) => {
    const t = activeTab();
    if (!t) return;
    const { x, y } = mapCoords(e);
    window.osBridge.browser.sendInput(t.tabId, { type: 'mouseMove', x, y, modifiers: getMods(e) });
  });
  canvas.addEventListener('wheel', (e) => {
    const t = activeTab();
    if (!t) return;
    e.preventDefault();
    const { x, y } = mapCoords(e);
    window.osBridge.browser.sendInput(t.tabId, {
      type: 'mouseWheel',
      x, y,
      deltaX: Math.round(-e.deltaX),
      deltaY: Math.round(-e.deltaY),
      canScroll: true,
    });
  }, { passive: false });
  canvas.addEventListener('keydown', (e) => {
    const t = activeTab();
    if (!t) return;
    e.stopPropagation();
    const modifiers = getMods(e);
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') return; // let paste event forward text
    const map = { Enter: 'Return', Backspace: 'Backspace', Escape: 'Escape', ArrowDown: 'Down', ArrowUp: 'Up', ArrowLeft: 'Left', ArrowRight: 'Right', Tab: 'Tab', Delete: 'Delete', Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown' };
    const code = map[e.key] || (e.key.length === 1 ? e.key : null);
    if (!code) return;
    window.osBridge.browser.sendInput(t.tabId, { type: 'keyDown', keyCode: code, modifiers });
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.isComposing) {
      window.osBridge.browser.sendInput(t.tabId, { type: 'char', keyCode: e.key, modifiers });
    }
    if (e.key === 'Tab' || e.key.startsWith('Arrow')) e.preventDefault();
  });
  canvas.addEventListener('keyup', (e) => {
    const t = activeTab();
    if (!t) return;
    const map = { Enter: 'Return', Backspace: 'Backspace', Escape: 'Escape', ArrowDown: 'Down', ArrowUp: 'Up', ArrowLeft: 'Left', ArrowRight: 'Right', Tab: 'Tab', Delete: 'Delete', Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown' };
    const code = map[e.key] || (e.key.length === 1 ? e.key : null);
    if (code) window.osBridge.browser.sendInput(t.tabId, { type: 'keyUp', keyCode: code, modifiers: getMods(e) });
  });
  canvas.addEventListener('compositionend', (e) => {
    const t = activeTab();
    if (t && e.data) window.osBridge.browser.insertText(t.tabId, e.data);
  });
  canvas.addEventListener('paste', (e) => {
    const t = activeTab();
    const txt = e.clipboardData && e.clipboardData.getData('text/plain');
    if (t && txt) {
      e.preventDefault();
      window.osBridge.browser.insertText(t.tabId, txt);
    }
  });

  // Navigation bar
  const go = async () => {
    const url = addrEl.value.trim();
    if (!url) return;
    let t = activeTab();
    if (!t) {
      t = await window.osBridge.browser.newTab(wid, url);
      activeTabId = t.tabId;
    } else {
      await window.osBridge.browser.navigate(t.tabId, url);
    }
    resizeActiveTab();
  };
  body.querySelector('[data-testid="browser-go"]').addEventListener('click', go);
  addrEl.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') go();
  });
  body.querySelector('[data-testid="browser-back"]').addEventListener('click', () => activeTab() && window.osBridge.browser.back(activeTab().tabId));
  body.querySelector('[data-testid="browser-forward"]').addEventListener('click', () => activeTab() && window.osBridge.browser.forward(activeTab().tabId));
  body.querySelector('[data-testid="browser-reload"]').addEventListener('click', () => activeTab() && window.osBridge.browser.reload(activeTab().tabId));
  body.querySelector('[data-role="stop"]').addEventListener('click', () => activeTab() && window.osBridge.browser.stop(activeTab().tabId));
  body.querySelector('[data-role="retry"]').addEventListener('click', () => activeTab() && window.osBridge.browser.reload(activeTab().tabId));
  muteBtn.addEventListener('click', () => activeTab() && window.osBridge.browser.toggleMute(activeTab().tabId));
  body.querySelectorAll('[data-quick]').forEach((b) => {
    b.addEventListener('click', () => { addrEl.value = b.getAttribute('data-quick'); go(); });
  });

  // Create initial tab
  window.osBridge.browser.newTab(wid, (win.meta && win.meta.url) || '').then((nt) => {
    activeTabId = nt.tabId;
    resizeActiveTab();
  });

  return {
    renderTabs,
    handleFrame,
    selectTab: (tid) => { activeTabId = tid; lastTabsSig = ''; renderTabs(tabList); drawCurrentFrame(); resizeActiveTab(); },
    destroy: () => {
      ro.disconnect();
      for (const f of canvasFrames.values()) { if (f.bitmap && f.bitmap.close) f.bitmap.close(); }
      canvasFrames.clear();
      window.osBridge.browser.closeWindow(wid);
    },
    update: (osState) => renderTabs(osState.browsers),
  };
}

// =========================================================================
// 7. Help / Manual
// =========================================================================
export function mountHelp(body) {
  let activeId = MANUAL_SECTIONS[0].id;
  body.innerHTML = `
    <div class="help-layout">
      <div class="help-nav">
        ${MANUAL_SECTIONS.map((s) => `<button class="files-nav-btn" data-sec="${s.id}">${esc(s.title)}</button>`).join('')}
      </div>
      <div class="help-content" data-role="content"></div>
    </div>
  `;
  const contentEl = body.querySelector('[data-role="content"]');
  const render = () => {
    const sec = MANUAL_SECTIONS.find((s) => s.id === activeId) || MANUAL_SECTIONS[0];
    contentEl.innerHTML = sec.html;
    body.querySelectorAll('.files-nav-btn').forEach((b) => b.classList.toggle('active', b.getAttribute('data-sec') === activeId));
  };
  body.querySelectorAll('.files-nav-btn').forEach((b) => {
    b.addEventListener('click', () => { activeId = b.getAttribute('data-sec'); render(); });
  });
  render();
  return { update: () => {} };
}

// =========================================================================
// 8. Widgets & Notification Center Drawers
// =========================================================================
export function mountWidgetsDrawer(drawer, env) {
  drawer.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center">
      <strong style="font-size:13.5px">小组件面板</strong>
      <button class="btn btn-sm btn-ghost" data-role="close">×</button>
    </div>
    <div class="widget-card">
      <div class="widget-card-title">
        <span>日历与时钟</span>
        <span style="display:flex;gap:4px">
          <button class="btn btn-sm" data-role="cal-prev" aria-label="上个月">‹</button>
          <button class="btn btn-sm" data-role="cal-next" aria-label="下个月">›</button>
        </span>
      </div>
      <div data-role="cal-label" style="font-size:12px;font-weight:600;color:var(--accent)"></div>
      <div class="cal-grid" data-role="cal-grid"></div>
    </div>
    <div class="widget-card">
      <div class="widget-card-title"><span>倒计时</span><span class="mono" data-role="timer-readout">5.0s</span></div>
      <div style="display:flex;gap:5px;align-items:center">
        <input class="field-input mono" data-testid="widget-timer-input" data-system-id="outer" type="number" min="1" max="3600" value="5" style="width:66px" aria-label="倒计时秒数" />
        <button class="btn btn-sm btn-primary" data-testid="widget-timer-start" data-system-id="outer">开始</button>
        <button class="btn btn-sm" data-testid="widget-timer-pause" data-system-id="outer">暂停</button>
        <button class="btn btn-sm" data-testid="widget-timer-reset" data-system-id="outer">重置</button>
      </div>
    </div>
    <div class="widget-card">
      <div class="widget-card-title"><span>秒表</span><span class="mono" data-role="sw-readout">00:00.0</span></div>
      <div style="display:flex;gap:5px">
        <button class="btn btn-sm btn-primary" data-role="sw-toggle">开始/暂停</button>
        <button class="btn btn-sm" data-role="sw-reset">归零</button>
      </div>
    </div>
    <div class="widget-card">
      <div class="widget-card-title"><span>便笺</span><button class="btn btn-sm" data-testid="widget-note-save" data-system-id="outer">保存</button></div>
      <textarea class="field-input" data-testid="widget-note-text" data-system-id="outer" rows="4" style="height:86px;padding:6px;line-height:1.45;resize:vertical"></textarea>
    </div>
    <div class="widget-card">
      <div class="widget-card-title"><span>剪贴板历史</span></div>
      <div data-testid="widget-clipboard-list" data-system-id="outer" style="max-height:92px;overflow-y:auto;font-size:11px;display:flex;flex-direction:column;gap:3px"></div>
    </div>
    <div class="widget-card">
      <div class="widget-card-title"><span>快捷设置</span></div>
      <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
        <label style="display:inline-flex;align-items:center;gap:4px;font-size:11.5px"><input type="checkbox" data-role="quick-dnd" /> 免打扰</label>
        ${['#3B6CF6', '#0D9488', '#D97706', '#7C3AED', '#E11D48'].map((h) => `<button class="accent-swatch" data-qaccent="${h}" style="width:20px;height:20px;background:${h}"></button>`).join('')}
      </div>
    </div>
  `;

  const timerInp = drawer.querySelector('[data-testid="widget-timer-input"]');
  const timerOut = drawer.querySelector('[data-role="timer-readout"]');
  const swOut = drawer.querySelector('[data-role="sw-readout"]');
  const noteEl = drawer.querySelector('[data-testid="widget-note-text"]');
  const cbList = drawer.querySelector('[data-testid="widget-clipboard-list"]');
  const calLabel = drawer.querySelector('[data-role="cal-label"]');
  const calGrid = drawer.querySelector('[data-role="cal-grid"]');
  const qDnd = drawer.querySelector('[data-role="quick-dnd"]');
  let latestWidgets = null;

  drawer.querySelector('[data-role="close"]').addEventListener('click', () => env.toggleWidgets(false));
  drawer.querySelector('[data-role="cal-prev"]').addEventListener('click', () => {
    window.osBridge.outer.updateWidgets({ calendarOffsetMonths: ((latestWidgets && latestWidgets.calendarOffsetMonths) || 0) - 1 });
  });
  drawer.querySelector('[data-role="cal-next"]').addEventListener('click', () => {
    window.osBridge.outer.updateWidgets({ calendarOffsetMonths: ((latestWidgets && latestWidgets.calendarOffsetMonths) || 0) + 1 });
  });
  drawer.querySelector('[data-testid="widget-timer-start"]').addEventListener('click', () => {
    const sec = Math.max(1, Number(timerInp.value) || 5);
    const remain = latestWidgets && !latestWidgets.timerRunning && latestWidgets.timerRemain > 0 && latestWidgets.timerSeconds === sec ? latestWidgets.timerRemain : sec;
    window.osBridge.outer.updateWidgets({ timerSeconds: sec, timerRemain: remain, timerRunning: true });
  });
  drawer.querySelector('[data-testid="widget-timer-pause"]').addEventListener('click', () => {
    window.osBridge.outer.updateWidgets({ timerRunning: false });
  });
  drawer.querySelector('[data-testid="widget-timer-reset"]').addEventListener('click', () => {
    const sec = Math.max(1, Number(timerInp.value) || 5);
    window.osBridge.outer.updateWidgets({ timerSeconds: sec, timerRemain: sec, timerRunning: false });
  });
  drawer.querySelector('[data-role="sw-toggle"]').addEventListener('click', () => {
    window.osBridge.outer.updateWidgets({ stopwatchRunning: !(latestWidgets && latestWidgets.stopwatchRunning) });
  });
  drawer.querySelector('[data-role="sw-reset"]').addEventListener('click', () => {
    window.osBridge.outer.updateWidgets({ stopwatchRunning: false, stopwatchMs: 0 });
  });
  drawer.querySelector('[data-testid="widget-note-save"]').addEventListener('click', () => {
    window.osBridge.outer.updateWidgets({ noteText: noteEl.value });
    env.toast('便笺已保存', '便笺内容已保存到当前数据目录。');
  });
  noteEl.addEventListener('keydown', (e) => e.stopPropagation());
  timerInp.addEventListener('keydown', (e) => e.stopPropagation());
  qDnd.addEventListener('change', () => window.osBridge.outer.updateSettings({ dnd: qDnd.checked }));
  drawer.querySelectorAll('[data-qaccent]').forEach((b) => {
    b.addEventListener('click', () => window.osBridge.outer.updateSettings({ accent: b.getAttribute('data-qaccent') }));
  });

  function renderCalendar(offsetMonths) {
    const now = new Date();
    const d = new Date(now.getFullYear(), now.getMonth() + offsetMonths, 1);
    const yr = d.getFullYear(), mo = d.getMonth();
    calLabel.textContent = `${yr} 年 ${mo + 1} 月`;
    const firstDow = d.getDay();
    const daysInMo = new Date(yr, mo + 1, 0).getDate();
    let html = ['日', '一', '二', '三', '四', '五', '六'].map((x) => `<div class="cal-hdr">${x}</div>`).join('');
    for (let i = 0; i < firstDow; i++) html += `<div class="cal-day dim"></div>`;
    for (let day = 1; day <= daysInMo; day++) {
      const isToday = offsetMonths === 0 && day === now.getDate();
      html += `<div class="cal-day ${isToday ? 'today' : ''}">${day}</div>`;
    }
    calGrid.innerHTML = html;
  }

  let lastCalOff = null;
  let lastCbSig = '';
  function update(osState) {
    if (!osState) return;
    const w = osState.outer.widgets;
    latestWidgets = w;
    timerOut.textContent = `${(w.timerRemain || 0).toFixed(1)}s`;
    const swSec = (w.stopwatchMs || 0) / 1000;
    swOut.textContent = `${String(Math.floor(swSec / 60)).padStart(2, '0')}:${(swSec % 60).toFixed(1).padStart(4, '0')}`;
    if (document.activeElement !== noteEl) noteEl.value = w.noteText || '';
    if (lastCalOff !== (w.calendarOffsetMonths || 0)) {
      lastCalOff = w.calendarOffsetMonths || 0;
      renderCalendar(lastCalOff);
    }
    qDnd.checked = Boolean(osState.outer.settings.dnd);
    const cbs = osState.outer.clipboardHistory || [];
    const cbSig = cbs.slice(0, 8).map((c) => c.id).join('|');
    if (cbSig !== lastCbSig) {
      lastCbSig = cbSig;
      cbList.innerHTML = cbs.slice(0, 8).map((c) => `
        <div style="padding:4px 6px;background:#F8FAFC;border-radius:4px;border:1px solid #E2E8F0;word-break:break-all">
          <span class="badge badge-muted" style="margin-right:4px">${c.source === 'spreadsheet' ? '表格' : '文本'}</span>${esc(c.text.slice(0, 80))}
        </div>
      `).join('') || `<div style="color:#94A3B8">暂无复制记录</div>`;
    }
  }
  return { update };
}

export function mountNotifDrawer(drawer, env) {
  drawer.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center">
      <strong style="font-size:13.5px">通知中心</strong>
      <div style="display:flex;gap:5px">
        <button class="btn btn-sm" data-role="clear">清空</button>
        <button class="btn btn-sm btn-ghost" data-role="close">×</button>
      </div>
    </div>
    <div data-testid="widget-notifications" data-system-id="outer" style="display:flex;flex-direction:column;gap:6px"></div>
  `;
  const listEl = drawer.querySelector('[data-testid="widget-notifications"]');
  drawer.querySelector('[data-role="close"]').addEventListener('click', () => env.toggleNotifs(false));
  drawer.querySelector('[data-role="clear"]').addEventListener('click', () => window.osBridge.outer.clearNotifications());

  let lastNotifSig = '';
  function update(osState) {
    if (!osState) return;
    const list = osState.outer.notifications || [];
    const nSig = list.map((n) => n.id).join('|');
    if (nSig === lastNotifSig) return;
    lastNotifSig = nSig;
    listEl.innerHTML = list.map((n) => `
      <div class="widget-card" style="padding:8px 10px;border-left:3px solid ${n.kind === 'error' ? '#DC2626' : (n.kind === 'timer' ? '#D97706' : 'var(--accent)')}">
        <div style="display:flex;justify-content:space-between;font-size:11.5px;font-weight:700"><span>${esc(n.title)}</span><span style="font-weight:400;color:#94A3B8">${new Date(n.time).toLocaleTimeString('zh-CN', { hour12: false })}</span></div>
        <div style="font-size:11.5px;color:#475569">${esc(n.body)}</div>
      </div>
    `).join('') || `<div style="text-align:center;color:#94A3B8;padding:18px;font-size:12px">暂无新通知</div>`;
  }
  return { update };
}
