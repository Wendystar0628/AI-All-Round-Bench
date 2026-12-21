import { icon } from './icons.js';
import { el, clear, svgEl, clone, fmtTime, bytes, columnName, parseAddress, addressOf, rangeAddresses, clamp, download } from './utils.js';
import { DEFAULT_SCENE } from './fixtures.js';

const CHART_COLORS = ['#2a78d6', '#eb6834', '#1baf7a', '#6250d6'];
const scopeDataset = (system, win, testid, extra = {}) => ({ testid, systemId: win.systemId, windowId: win.id, ...extra });
const fileIcon = (name, type) => icon(type === 'dir' ? 'folder' : name.endsWith('.sheet') ? 'spreadsheet' : name.endsWith('.scene') ? 'helicopter' : name.endsWith('.os') || name.endsWith('.kernel') ? 'editor' : name.endsWith('.snap') ? 'snapshot' : 'document');

function button(label, testid, system, win, action, className = 'btn', extra = {}) {
  return el('button', { class: className, dataset: scopeDataset(system, win, testid, extra), onclick: action }, label);
}
function field(label, control, className = 'field') { return el('label', { class: className }, el('span', {}, label), control); }

export function renderApp(ui, system, win, container, options = {}) {
  clear(container);
  const scope = options.scopeWin || win;
  container.dataset.systemId = scope.systemId;
  container.dataset.windowId = scope.id;
  container.dataset.appId = win.appId;
  switch (win.appId) {
    case 'files': return renderFiles(ui, system, win, container, scope);
    case 'spreadsheet': return renderSpreadsheet(ui, system, win, container, scope);
    case 'editor': return renderEditor(ui, system, win, container, scope);
    case 'tasks': return renderTasks(ui, system, win, container, scope);
    case 'settings': return renderSettings(ui, system, win, container, scope);
    case 'widgets': return renderWidgets(ui, system, win, container, scope);
    case 'browser': return renderBrowser(ui, system, win, container, scope);
    case 'player': return renderPlayer(ui, system, win, container, scope);
    case 'charts': return renderCharts(ui, system, win, container, scope);
    case 'systems': return renderSystems(ui, system, win, container, scope);
    case 'help': return renderHelp(ui, system, win, container, scope);
    default: container.append(el('div', { class: 'empty-state' }, '暂无应用界面'));
  }
}

function renderFiles(ui, system, win, container, scope) {
  const d = win.data; d.path = d.path || '/Documents'; d.selection = d.selection || [];
  const app = el('div', { class: 'files-app' });
  const toolbar = el('div', { class: 'toolbar' });
  const pathInput = el('input', { class: 'files-path', dataset: scopeDataset(system, scope, 'files-path', { filePath: d.path }), value: d.path, onchange: () => navigate(d.pathInput.value), onkeydown: (e) => { if (e.key === 'Enter') navigate(pathInput.value); } });
  const d0 = { pathInput };
  function navigate(path) {
    const normalized = system.vfs.normalize(path || '/');
    if (!system.vfs.exists(normalized) || system.vfs.stat(normalized).type !== 'dir') { ui.toast(system, '目录不存在', 'bad'); return; }
    d.path = normalized; d.selection = []; ui.refreshWindow(system, win);
  }
  toolbar.append(
    button('新建文件', 'files-new-file', system, scope, async () => { const name = await ui.prompt(system, '新建文件', '输入文件名，例如 笔记.txt', '未命名.txt'); if (!name) return; try { system.vfs.write(`${d.path}/${name}`, ''); ui.notify(system, `已新建 ${name}`, 'good'); ui.refreshWindow(system, win); } catch (e) { ui.toast(system, e.message, 'bad'); } }),
    button('新建文件夹', 'files-new-folder', system, scope, async () => { const name = await ui.prompt(system, '新建文件夹', '输入文件夹名称', '新建文件夹'); if (!name) return; try { system.vfs.mkdir(`${d.path}/${name}`); ui.notify(system, `已新建文件夹 ${name}`, 'good'); ui.refreshWindow(system, win); } catch (e) { ui.toast(system, e.message, 'bad'); } }),
    button('打开', 'files-open', system, scope, () => { const path = d.selection[0]; if (path) ui.openFile(system, path); }),
    button('复制', 'files-copy', system, scope, () => { if (!d.selection.length) return; system.fileClipboard = { systemId: system.id, paths: [...d.selection], cut: false }; ui.toast(system, `已复制 ${d.selection.length} 项`, 'good'); }),
    button('剪切', 'files-cut', system, scope, () => { if (!d.selection.length) return; system.fileClipboard = { systemId: system.id, paths: [...d.selection], cut: true }; ui.toast(system, `已剪切 ${d.selection.length} 项`, 'good'); }),
    button('粘贴', 'files-paste', system, scope, () => {
      const clip = system.fileClipboard; if (!clip?.paths?.length) return;
      if (clip.systemId === system.id) { for (const p of clip.paths) { try { const target = system.vfs.uniquePath(`${d.path}/${system.vfs.base(p)}`); clip.cut ? system.vfs.move(p, target) : system.vfs.copy(p, target); } catch (e) { ui.toast(system, e.message, 'bad'); } } ui.refreshWindow(system, win); }
      else { const source = ui.systems.get(clip.systemId); if (source) { ui.transferFiles(source, clip.paths, system, d.path); if (clip.cut) for (const p of clip.paths) { try { source.vfs.remove(p, false); } catch {} } } }
    }),
    el('span', { class: 'spacer' }),
    button('重命名', 'files-rename', system, scope, async () => { const path = d.selection[0]; if (!path) return; const name = await ui.prompt(system, '重命名', '输入新名称', system.vfs.base(path)); if (!name || name === system.vfs.base(path)) return; try { system.vfs.rename(path, `${system.vfs.parent(path)}/${name}`); ui.refreshWindow(system, win); } catch (e) { ui.toast(system, e.message, 'bad'); } }, 'btn small'),
    button('删除', 'files-delete', system, scope, () => { for (const p of d.selection) { try { system.vfs.remove(p, true); } catch (e) { ui.toast(system, e.message, 'bad'); } } if (d.selection.length) ui.notify(system, `${d.selection.length} 个项目已移入回收站`, 'warn'); d.selection = []; ui.refreshWindow(system, win); }, 'btn small danger')
  );
  toolbar.append(button('导入', 'files-import', system, scope, async () => { const file = await window.desktopHost.openFile(); if (!file) return; try { const path = system.vfs.uniquePath(`${d.path}/${file.name}`); system.vfs.write(path, file.content); ui.notify(system, `已导入 ${file.name}`, 'good'); ui.refreshWindow(system, win); } catch (e) { ui.toast(system, e.message, 'bad'); } }, 'btn small'));
  toolbar.append(pathInput);
  const body = el('div', { class: 'files-body' });
  const sidebar = el('div', { class: 'files-sidebar' });
  const navs = [['/Documents', '文档', 'document'], ['/Downloads', '下载', 'download'], ['/Demo', '示例素材', 'demo'], ['/Programs', '程序', 'editor'], ['/System', '系统文件', 'settings'], ['/Records', '排演记录', 'player'], ['/Snapshots', '快照', 'snapshot'], ['/Trash', '回收站', 'trash']];
  for (const [path, label, art] of navs) sidebar.append(el('button', { class: `files-nav${d.path === path ? ' active' : ''}`, dataset: scopeDataset(system, scope, 'files-nav', { filePath: path }), onclick: () => navigate(path) }, icon(art), label));
  const main = el('div', { class: 'files-main' });
  const list = el('div', { class: 'files-list', dataset: scopeDataset(system, scope, 'files-list', { filePath: d.path }) });
  const isTrash = d.path === '/Trash';
  const items = isTrash ? system.vfs.trashItems().map((t) => ({ path: t.path, name: t.name, type: 'file', size: bytes(system.vfs.stat(t.path)?.size || 0), trash: t })) : system.vfs.list(d.path, system.config.fileSort);
  if (!items.length) list.append(el('div', { class: 'empty-state', style: { gridColumn: '1 / -1' } }, icon(isTrash ? 'trash' : 'folder'), el('b', {}, isTrash ? '回收站为空' : '此文件夹为空'), '可以新建文件，或从其他系统拖入独立副本'));
  for (const item of items) {
    const node = el('button', { class: `files-item${d.selection.includes(item.path) ? ' selected' : ''}`, dataset: scopeDataset(system, scope, 'files-item', { filePath: item.path }), draggable: !isTrash, title: item.path },
      fileIcon(item.name, item.type), el('span', {}, item.name), el('small', {}, item.type === 'dir' ? '文件夹' : item.size));
    node.addEventListener('click', (event) => {
      if (event.ctrlKey || event.metaKey) { d.selection = d.selection.includes(item.path) ? d.selection.filter((p) => p !== item.path) : [...d.selection, item.path]; }
      else d.selection = [item.path];
      list.querySelectorAll('.files-item').forEach((n) => n.classList.toggle('selected', d.selection.includes(n.dataset.filePath))); updateStatus();
    });
    node.addEventListener('dblclick', () => { if (isTrash) restoreTrash(item); else if (item.type === 'dir') navigate(item.path); else ui.openFile(system, item.path); });
    node.addEventListener('contextmenu', (event) => {
      event.preventDefault(); event.stopPropagation(); d.selection = [item.path];
      ui.showContextMenu(system, event.clientX, event.clientY, isTrash ? [{ label: '恢复', action: () => restoreTrash(item) }, { label: '永久删除', danger: true, action: () => { system.vfs.nodes.delete(item.path); ui.refreshWindow(system, win); } }] : [
        { label: '打开', action: () => item.type === 'dir' ? navigate(item.path) : ui.openFile(system, item.path) },
        { label: '在编辑器中打开', action: () => ui.openEditor(system, item.path) },
        { label: '复制', action: () => { system.fileClipboard = { systemId: system.id, paths: [item.path], cut: false }; } },
        { label: '剪切', action: () => { system.fileClipboard = { systemId: system.id, paths: [item.path], cut: true }; } },
        { label: '重命名', action: async () => { const name = await ui.prompt(system, '重命名', '输入新名称', item.name); if (name) { try { system.vfs.rename(item.path, `${system.vfs.parent(item.path)}/${name}`); ui.refreshWindow(system, win); } catch (e) { ui.toast(system, e.message, 'bad'); } } } },
        ...(item.type === 'dir' ? [] : [{ label: '保存到本机', action: () => { try { download(item.name, system.vfs.read(item.path)); ui.notify(system, `已保存到本机：${item.name}`, 'good'); } catch (e) { ui.toast(system, e.message, 'bad'); } } }]),
        { label: '删除', danger: true, action: () => { system.vfs.remove(item.path, true); ui.notify(system, `${item.name} 已移入回收站`, 'warn'); ui.refreshWindow(system, win); } }
      ]);
    });
    node.addEventListener('dragstart', (event) => { const paths = d.selection.includes(item.path) ? [...d.selection] : [item.path]; event.dataTransfer.setData('application/x-nested-os', JSON.stringify({ systemId: system.id, paths })); event.dataTransfer.effectAllowed = 'copy'; });
    list.append(node);
  }
  function restoreTrash(item) { try { const target = system.vfs.restoreTrash(item.path); ui.notify(system, `已恢复到 ${target}`, 'good'); ui.refreshWindow(system, win); } catch (e) { ui.toast(system, e.message, 'bad'); } }
  list.addEventListener('dragover', (event) => { event.preventDefault(); list.classList.add('drop-target'); event.dataTransfer.dropEffect = 'copy'; });
  list.addEventListener('dragleave', () => list.classList.remove('drop-target'));
  list.addEventListener('drop', (event) => {
    event.preventDefault(); list.classList.remove('drop-target');
    try { const payload = JSON.parse(event.dataTransfer.getData('application/x-nested-os')); const source = ui.systems.get(payload.systemId); if (source) ui.transferFiles(source, payload.paths, system, d.path); }
    catch { ui.toast(system, '仅支持从嵌套系统文件管理器传递文件', 'warn'); }
  });
  const status = el('div', { class: 'statusbar' }, el('span', { class: 'file-count' }, `${items.length} 个项目`), el('span', {}, `已用 ${bytes(system.vfs.used())} / ${bytes(system.vfs.storageLimit)}`), el('span', { style: { marginLeft: 'auto' } }, '拖放文件可在系统间复制独立副本'));
  function updateStatus() { status.querySelector('.file-count').textContent = `已选择 ${d.selection.length} / ${items.length} 项`; }
  main.append(list, status); body.append(sidebar, main); app.append(toolbar, body); container.append(app);
}

function renderSpreadsheet(ui, system, win, container, scope) {
  const doc = system.workbooks?.get(win.data.path); if (!doc) return container.append(el('div', { class: 'empty-state' }, '工作簿未载入'));
  const model = doc.model, d = win.data;
  d.activeCell = d.activeCell || 'A1'; d.selection = d.selection || d.activeCell; d.rangeEnd = d.rangeEnd || d.activeCell;
  const app = el('div', { class: 'sheet-app' });
  const toolbar = el('div', { class: 'toolbar' });
  const filename = el('input', { class: 'sheet-filename', dataset: scopeDataset(system, scope, 'sheet-filename'), value: doc.path, onchange: () => { const next = system.vfs.normalize(filename.value); if (next !== doc.path && !system.vfs.exists(next)) { try { if (system.vfs.exists(doc.path)) system.vfs.rename(doc.path, next); system.workbooks.delete(doc.path); doc.path = next; win.data.path = next; d.docId = next; } catch (e) { ui.toast(system, e.message, 'bad'); } } ui.refreshWindow(system, win); } });
  toolbar.append(filename,
    button('新建', 'sheet-new', system, scope, async () => { const path = await ui.prompt(system, '新建工作簿', '输入保存路径', '/Documents/未命名工作簿.sheet'); if (path) ui.openWorkbook(system, path); }),
    button('打开', 'sheet-open', system, scope, async () => { const path = await ui.prompt(system, '打开工作簿', '输入工作簿路径', '/Demo/sample.sheet'); if (path) ui.openWorkbook(system, path); }),
    button('保存', 'sheet-save', system, scope, () => ui.saveWorkbook(system, win), 'btn primary'),
    button('撤销', 'sheet-undo', system, scope, () => undo(-1), 'btn small'),
    button('重做', 'sheet-redo', system, scope, () => undo(1), 'btn small'),
    button('复制', 'sheet-copy', system, scope, () => copySelection(), 'btn small'),
    button('粘贴', 'sheet-paste', system, scope, () => pasteSelection(), 'btn small'),
    button('加粗', 'sheet-bold', system, scope, () => { const before = model.snapshot(); const bold = !rangeAddresses(d.selection).every((addr) => model.formats[addr]?.bold); for (const addr of rangeAddresses(d.selection)) model.formats[addr] = { ...(model.formats[addr] || {}), bold }; recordHistory(before); doc.dirty = true; d.dirty = true; ui.refreshWindow(system, win); }, 'btn small'),
    el('span', { class: 'spacer' }), el('span', { class: `pill ${d.dirty ? 'warn' : 'good'}` }, d.dirty ? '未保存' : '已保存')
  );
  const formulaRow = el('div', { class: 'formula-row' }, el('div', { class: 'formula-name' }, d.activeCell), el('div', { class: 'formula-fx' }, 'ƒx'), el('input', { class: 'sheet-formula', dataset: scopeDataset(system, scope, 'sheet-formula'), value: model.cells[d.activeCell] ?? '', onkeydown: (event) => { if (event.key === 'Enter') { commit(formula.value, d.activeCell); event.currentTarget.blur(); } } }));
  const formula = formulaRow.querySelector('.sheet-formula');
  const wrap = el('div', { class: 'sheet-grid-wrap' });
  const table = el('table', { class: 'sheet-grid', dataset: scopeDataset(system, scope, 'sheet-grid') });
  const thead = el('thead'), trHead = el('tr'); trHead.append(el('th', { class: 'corner' }));
  for (let c = 0; c < 10; c++) trHead.append(el('th', {}, columnName(c)));
  thead.append(trHead); table.append(thead);
  const tbody = el('tbody');
  const selected = rangeAddresses(d.selection);
  for (let r = 0; r < 24; r++) {
    const tr = el('tr'); tr.append(el('th', { class: 'row-head' }, r + 1));
    for (let c = 0; c < 10; c++) {
      const addr = addressOf(c, r); const raw = model.cells[addr] ?? ''; const error = model.errors.get(addr); let value = raw;
      if (!error) { try { value = model.values.get(addr) ?? model.cell(addr); } catch { value = '#错误'; } }
      const format = model.formats[addr] || {};
      const cell = el('td', {}, el('button', { class: `sheet-cell${addr === d.activeCell ? ' active' : ''}${selected.includes(addr) ? ' in-range' : ''}${error ? ' error' : ''}`, style: { fontWeight: format.bold ? 700 : 400, fontStyle: format.italic ? 'italic' : 'normal', textAlign: format.align || 'left', color: format.color || '' }, dataset: scopeDataset(system, scope, 'sheet-cell', { cellAddress: addr }), title: error || String(raw) }, error ? '#错误' : String(value)));
      cell.addEventListener('click', (event) => { if (event.shiftKey) d.rangeEnd = addr; else { d.activeCell = addr; d.rangeEnd = addr; } d.selection = `${d.activeCell}:${d.rangeEnd}`; ui.refreshWindow(system, win); });
      cell.addEventListener('dblclick', () => editCell(addr, cell));
      tr.append(cell);
    }
    tbody.append(tr);
  }
  table.append(tbody); wrap.append(table);
  const status = el('div', { class: 'statusbar' }, el('span', {}, `选区 ${d.selection}`), el('span', {}, `版本 ${model.version}`), el('span', { class: 'sheet-error' }, model.errors.size ? [...model.errors.values()][0] : '公式已按依赖关系重算'), el('span', { style: { marginLeft: 'auto' } }, 'Ctrl+C / Ctrl+V · Shift 扩展选区 · Enter 提交'));
  app.append(toolbar, formulaRow, wrap, status); container.append(app);
  function editCell(addr, cell) {
    d.activeCell = addr; const input = el('input', { value: model.cells[addr] ?? '' }); clear(cell); cell.append(input); input.focus(); input.select();
    const finish = () => { commit(input.value, addr); }; input.addEventListener('blur', finish); input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); finish(); } if (e.key === 'Escape') ui.refreshWindow(system, win); });
  }
  function commit(value, addr) {
    if ((model.cells[addr] ?? '') === value) return;
    const before = model.snapshot(); model.set(addr, value); recordHistory(before); doc.dirty = true; d.dirty = true; ui.publishWorkbook(system, doc); ui.refreshWindow(system, win);
  }
  function recordHistory(before) {
    if (!doc.history.length) { doc.history.push(before); doc.historyIndex = 0; }
    doc.history = doc.history.slice(0, doc.historyIndex + 1); doc.history.push(model.snapshot());
    if (doc.history.length > 60) doc.history.shift();
    doc.historyIndex = doc.history.length - 1;
  }
  function undo(dir) { const next = doc.historyIndex + dir; if (next < 0 || next >= doc.history.length) return; doc.historyIndex = next; model.restore(doc.history[next]); doc.dirty = true; d.dirty = true; ui.publishWorkbook(system, doc); ui.refreshWindow(system, win); }
  function copySelection() {
    const addresses = rangeAddresses(d.selection); const rows = [];
    for (const addr of addresses) rows.push({ address: addr, raw: model.cells[addr] ?? '', value: model.values.get(addr) ?? '', format: clone(model.formats[addr] || {}) });
    ui.clipboard = { type: 'sheet', systemId: system.id, range: d.selection, rows };
    const text = rows.map((r) => String(r.raw)).join('\n'); ui.clipboardHistory.unshift({ type: '表格选区', text: `${d.selection}\n${text}`, at: Date.now() }); ui.clipboardHistory = ui.clipboardHistory.slice(0, 30);
    navigator.clipboard?.writeText(text).catch(() => {}); ui.toast(system, `已复制 ${d.selection}`, 'good');
  }
  function pasteSelection() {
    const clip = ui.clipboard; if (!clip) return;
    const before = model.snapshot(); const start = parseAddress(d.activeCell);
    if (clip.type === 'sheet') {
      for (const row of clip.rows) { const p = parseAddress(row.address); const origin = parseAddress(clip.range.split(':')[0]); const addr = addressOf(start.col + p.col - origin.col, start.row + p.row - origin.row); let raw = row.raw; if (typeof raw === 'string' && raw.startsWith('=')) raw = model.shiftFormula(raw, start.col - origin.col, start.row - origin.row); model.cells[addr] = raw; model.formats[addr] = clone(row.format || {}); }
    } else {
      const lines = String(clip.text || '').split(/\r?\n/); lines.forEach((line, r) => line.split('\t').forEach((value, c) => { model.cells[addressOf(start.col + c, start.row + r)] = value; }));
    }
    model.recalculate(); recordHistory(before); doc.dirty = true; d.dirty = true; ui.publishWorkbook(system, doc); ui.refreshWindow(system, win);
  }
}

function renderEditor(ui, system, win, container, scope) {
  const d = win.data; d.path = d.path || '/Documents/未命名.os';
  if (d.text === undefined) { try { d.text = system.vfs.read(d.path); } catch { d.text = '// 新程序\nvar i = 0\nwhile (i < 5) {\n  report("步骤 " + i)\n  i = i + 1\n}\n'; } }
  const app = el('div', { class: 'editor-app' });
  const toolbar = el('div', { class: 'toolbar' });
  const filename = el('input', { class: 'editor-filename', dataset: scopeDataset(system, scope, 'editor-filename'), value: d.path, onchange: () => { d.path = system.vfs.normalize(filename.value); ui.refreshWindow(system, win); } });
  const text = el('textarea', { class: 'editor-text', dataset: scopeDataset(system, scope, 'editor-text'), spellcheck: false, value: d.text, oninput: () => { d.text = text.value; d.dirty = true; } });
  text.addEventListener('keydown', (event) => { if (event.key === 'Tab') { event.preventDefault(); const start = text.selectionStart; text.setRangeText('  ', start, text.selectionEnd, 'end'); d.text = text.value; d.dirty = true; } });
  const output = el('div', { class: 'editor-output' });
  toolbar.append(filename,
    button('新建', 'editor-new', system, scope, async () => { const path = await ui.prompt(system, '新建程序', '输入程序路径', '/Programs/新程序.os'); if (path) ui.openEditor(system, path); }),
    button('打开', 'editor-open', system, scope, async () => { const path = await ui.prompt(system, '打开程序', '输入源文件路径', '/Programs/accumulate.os'); if (path) ui.openEditor(system, path); }),
    button('保存', 'editor-save', system, scope, () => save(), 'btn primary'),
    button('编译并运行', 'editor-run', system, scope, () => run()),
    el('span', { class: 'spacer' }), el('span', { class: `pill ${d.dirty ? 'warn' : 'good'}` }, d.dirty ? '未保存' : '已保存'));
  function save() { try { system.vfs.write(d.path, text.value); d.dirty = false; ui.notify(system, `程序已保存：${d.path}`, 'good'); ui.refreshWindow(system, win); ui.saveSession(); } catch (e) { ui.toast(system, e.message, 'bad'); } }
  function run() {
    try { system.vfs.write(d.path, text.value); d.dirty = false; const compilerProgram = [...system.processes.values()].find((p) => p.kind === 'compiler-program'); if (compilerProgram) system.sendMessage(compilerProgram.id, { source: text.value }); const pid = system.startProgram(d.path); output.textContent = pid ? `编译成功，进程 ${pid} 已启动\n` : '启动失败\n'; output.style.display = 'block'; if (!pid) throw new Error('请检查源文件语法'); ui.refreshWindow(system, win); }
    catch (e) { output.textContent = `编译错误：${e.message}\n`; output.style.display = 'block'; ui.toast(system, e.message, 'bad'); }
  }
  app.append(toolbar, text, output); container.append(app);
}

function renderTasks(ui, system, win, container, scope) {
  const d = win.data;
  const app = el('div', { class: 'tasks-app' });
  const quota = el('div', { class: 'quota-grid' });
  const mkQuota = (label, testid, value, unit, action, extra = {}) => {
    const input = el('input', { type: 'number', min: 1, value, dataset: scopeDataset(system, scope, testid, extra), onchange: () => action(Number(input.value)) });
    return el('div', { class: 'quota-card' }, el('label', {}, label), input, el('small', {}, unit));
  };
  quota.append(
    mkQuota('本系统总预算', 'tasks-budget', system.budget, '逻辑指令 / 0.1 秒步', (v) => { system.budget = Math.max(100, v); ui.toast(system, '总预算已调整', 'good'); }),
    mkQuota('实际拨付', 'tasks-granted', system.granted, '本步从父系统取得', () => {}),
    mkQuota('内存配额', 'tasks-memory', Math.round(system.memoryLimit / 1024 / 1024), `MB · 已用 ${bytes(system.memoryUsed())}`, (v) => { system.memoryLimit = Math.max(4, v) * 1024 * 1024; }),
    mkQuota('存储配额', 'tasks-storage', Math.round(system.vfs.storageLimit / 1024 / 1024), `MB · 已用 ${bytes(system.vfs.used())}`, (v) => { system.vfs.storageLimit = Math.max(1, v) * 1024 * 1024; })
  );
  for (const child of system.children) quota.append(mkQuota(`${child.name} 拨付上限`, 'tasks-grant', child.budget, '承载进程额度', (v) => { child.budget = Math.max(80, v); const carrier = [...system.processes.values()].find((p) => p.kind === 'carrier' && p.childId === child.id); if (carrier) carrier.quota = child.budget; }, { targetSystemId: child.id }));
  const wrap = el('div', { class: 'tasks-table-wrap' });
  const table = el('table', { class: 'tasks-table' });
  table.append(el('thead', {}, el('tr', {}, ...['进程 / 应用', '状态', '消耗 / 总额度', '剩余工作', '内存', '消息 / 错误', '操作'].map((t) => el('th', {}, t)))));
  const tbody = el('tbody');
  for (const p of system.processes.values()) {
    const stateLabel = { ready: '就绪', running: '运行', waiting: '等待', suspended: '挂起', ended: '结束', error: '异常' }[p.state] || p.state;
    const stateClass = p.state === 'error' ? 'bad' : p.state === 'waiting' || p.state === 'suspended' ? 'warn' : p.state === 'ended' ? '' : 'good';
    const row = el('tr', { dataset: { processId: p.id } });
    const name = el('div', { class: 'process-name' }, icon(p.kind === 'carrier' ? 'systems' : p.kind === 'kernel' ? 'settings' : p.kind === 'user' || p.kind === 'flight' ? 'editor' : 'tasks'), el('div', {}, p.name, el('small', {}, `${p.id} · ${p.kind}${p.kind === 'carrier' ? ` · 内含 ${p.childId} 内核与用户工作` : ''}`)));
    const actions = el('div', { class: 'task-actions' });
    if (!['ended', 'error'].includes(p.state)) actions.append(button(p.state === 'suspended' ? '继续' : '挂起', 'process-suspend', system, scope, () => { p.state === 'suspended' ? system.resumeProcess(p.id) : system.suspendProcess(p.id); }, 'btn small', { processId: p.id }));
    if (!['ended', 'error'].includes(p.state)) actions.append(button('结束', 'process-end', system, scope, () => { system.endProcess(p.id); ui.notify(system, `${p.name} 已结束`, 'warn'); }, 'btn small danger', { processId: p.id }));
    const quotaInput = el('input', { type: 'number', min: 4, value: p.quota, style: { width: '54px', height: '23px', background: 'rgba(0,0,0,.2)', border: '1px solid var(--line)', borderRadius: '5px', color: 'var(--ink)', padding: '0 4px', fontSize: '9px' }, onchange: () => { p.quota = Math.max(4, Number(quotaInput.value)); } });
    row.append(el('td', {}, name), el('td', {}, el('span', { class: `pill ${stateClass}` }, stateLabel)), el('td', {}, el('div', { style: { display: 'flex', alignItems: 'center', gap: '6px' } }, el('span', { style: { fontVariantNumeric: 'tabular-nums' } }, `${p.consumed}/${p.quota}`), quotaInput)), el('td', {}, p.remainingWork || '—'), el('td', {}, bytes(p.memory)), el('td', {}, el('span', { style: { color: p.error ? 'var(--bad)' : 'var(--muted)' } }, p.error || `${p.messages.length} 条消息`)), el('td', {}, actions));
    tbody.append(row);
  }
  table.append(tbody); wrap.append(table);
  const browserRows = [...system.windows.values()].filter((w) => w.appId === 'browser').flatMap((w) => (w.data.tabs || []).map((tab) => ({ w, tab })));
  if (browserRows.length) {
    const browserTable = el('div', { style: { padding: '10px 12px', borderTop: '1px solid var(--line)' } }, el('div', { class: 'start-section', style: { padding: '0 0 6px' } }, 'Chromium 网页视图 · 不计入自定义指令'));
    for (const { w, tab } of browserRows) browserTable.append(el('div', { class: 'snapshot-item' }, icon('browser'), el('span', {}, `${tab.title} · ${tab.url}`), el('span', { class: 'pill' }, tab.loadState), button('结束浏览器', 'browser-end', system, scope, () => { system.closeWindow(w.id); ui.onWindowClosed(system, w); }, 'btn small danger', { browserWindowId: w.id })));
    wrap.append(browserTable);
  }
  const status = el('div', { class: 'statusbar' }, el('span', {}, `总预算 ${system.budget} · 实际拨付 ${system.granted}`), el('span', {}, `内存 ${bytes(system.memoryUsed())} / ${bytes(system.memoryLimit)}`), el('span', {}, `存储 ${bytes(system.vfs.used())} / ${bytes(system.vfs.storageLimit)}`), el('span', { style: { marginLeft: 'auto' } }, '工作按实际逻辑单位计量，额度不是额外预算'));
  app.append(quota, wrap, status); container.append(app);
}

function renderSettings(ui, system, win, container, scope) {
  const app = el('div', { class: 'settings-app' });
  const nav = el('div', { class: 'settings-nav' }, el('h3', {}, '设置'), el('div', { class: 'active' }, '个性化'), el('div', {}, '系统信息'), el('div', {}, `层级 ${system.depth}`));
  const main = el('div', { class: 'settings-main' }, el('h2', {}, '个性化你的桌面'), el('p', {}, '设置立即生效，并保存在当前测试数据目录中。'));
  const nameInput = el('input', { type: 'text', value: ui.settings.name, onchange: () => { ui.settings.name = nameInput.value || 'Nested OS'; if (system.isRoot) system.name = ui.settings.name; ui.saveSettings(); ui.renderStartMenu(system); } });
  main.append(el('div', { class: 'setting-row' }, el('label', {}, '系统名称', el('small', {}, '显示在桌面水印与开始菜单')), nameInput));
  const wallpapers = el('div', { class: 'wallpaper-options' });
  for (const [value, label, file] of [['root', '松湖暮色', 'wallpaper-root.svg'], ['inner', '深空网格', 'wallpaper-inner.svg']]) {
    const option = el('button', { class: `wallpaper-option${ui.settings.wallpaper === value ? ' active' : ''}`, style: { backgroundImage: `url("./assets/${file}")` }, dataset: scopeDataset(system, scope, 'settings-wallpaper', { value }), onclick: () => { ui.settings.wallpaper = value; ui.saveSettings(); ui.refreshWindow(system, win); } }, el('span', {}, label));
    wallpapers.append(option);
  }
  main.append(el('div', { class: 'setting-row' }, el('label', {}, '壁纸', el('small', {}, '项目内自绘矢量风景图')), wallpapers));
  const accents = el('div', { class: 'accent-options' });
  for (const value of ['#8b7bff', '#5cc8ff', '#55d6a7', '#ffd166', '#ff8fc7']) accents.append(el('button', { class: `accent-option${ui.settings.accent === value ? ' active' : ''}`, style: { background: value }, dataset: scopeDataset(system, scope, 'settings-accent', { value }), 'aria-label': `强调色 ${value}`, onclick: () => { ui.settings.accent = value; ui.saveSettings(); ui.refreshWindow(system, win); } }));
  main.append(el('div', { class: 'setting-row' }, el('label', {}, '强调色', el('small', {}, '影响焦点、任务栏与控件')), accents));
  const scale = el('select', { dataset: scopeDataset(system, scope, 'settings-scale'), onchange: () => { ui.settings.scale = Number(scale.value); ui.saveSettings(); } }, ...[.9, 1, 1.1, 1.25].map((v) => el('option', { value: v, selected: ui.settings.scale === v }, `${Math.round(v * 100)}%`)));
  main.append(el('div', { class: 'setting-row' }, el('label', {}, '界面缩放', el('small', {}, '缩放后窗口坐标与输入仍按指针命中')), scale));
  main.append(el('div', { class: 'setting-row' }, el('label', {}, '系统', el('small', {}, 'Nested OS 1.0 · Electron 45.2.1 · WebGL 2')), el('span', { class: 'pill good' }, '本地运行')));
  app.append(nav, main); container.append(app);
}

function renderWidgets(ui, system, win, container, scope) {
  ui.timer = ui.timer || { duration: 5, remaining: 5, running: false, endAt: 0, fired: false };
  ui.calendarMonth = ui.calendarMonth || new Date();
  const app = el('div', { class: 'widgets-app' });
  const head = el('div', { class: 'widgets-head' }, el('div', {}, el('h2', {}, '小组件'), el('p', {}, '时钟、提醒与快捷设置共享根系统状态')), el('span', { class: 'pill good' }, '实时'));
  const grid = el('div', { class: 'widgets-grid' });
  const clockCard = el('div', { class: 'widget-card' }, el('h3', {}, '时钟与日历'), el('div', { class: 'widget-clock' }, new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })), el('div', { class: 'widget-date' }, new Date().toLocaleDateString('zh-CN', { dateStyle: 'full' })));
  const cal = el('div', { class: 'widget-card wide' }, el('h3', {}, '日历', el('div', { style: { display: 'flex', gap: '4px' } }, el('button', { class: 'icon-btn', 'aria-label': '上个月', onclick: () => { ui.calendarMonth = new Date(ui.calendarMonth.getFullYear(), ui.calendarMonth.getMonth() - 1, 1); ui.refreshWindow(system, win); } }, '‹'), el('button', { class: 'icon-btn', 'aria-label': '下个月', onclick: () => { ui.calendarMonth = new Date(ui.calendarMonth.getFullYear(), ui.calendarMonth.getMonth() + 1, 1); ui.refreshWindow(system, win); } }, '›'))));
  const month = ui.calendarMonth;
  cal.append(el('div', { class: 'calendar-head' }, el('span', {}, `${month.getFullYear()} 年 ${month.getMonth() + 1} 月`), el('button', { class: 'btn small', onclick: () => { ui.calendarMonth = new Date(); ui.refreshWindow(system, win); } }, '今天')));
  const calGrid = el('div', { class: 'calendar-grid' }); for (const w of ['一', '二', '三', '四', '五', '六', '日']) calGrid.append(el('span', { style: { color: 'var(--soft)' } }, w));
  const first = new Date(month.getFullYear(), month.getMonth(), 1); const offset = (first.getDay() + 6) % 7; const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate(); const today = new Date();
  for (let i = 0; i < offset; i++) calGrid.append(el('span', {}));
  for (let day = 1; day <= days; day++) calGrid.append(el('span', { class: day === today.getDate() && month.getMonth() === today.getMonth() && month.getFullYear() === today.getFullYear() ? 'today' : '' }, day));
  cal.append(calGrid);
  const timerCard = el('div', { class: 'widget-card' }, el('h3', {}, '倒计时', el('span', { class: 'pill' }, '到点通知')));
  const timerDisplay = el('div', { class: 'timer-display' }, fmtTime(ui.timer.remaining, 0));
  const timerInput = el('input', { type: 'number', min: 1, value: ui.timer.duration, dataset: scopeDataset(system, scope, 'widget-timer-input'), onchange: () => { ui.timer.duration = Math.max(1, Number(timerInput.value)); if (!ui.timer.running) ui.timer.remaining = ui.timer.duration; timerDisplay.textContent = fmtTime(ui.timer.remaining, 0); } });
  timerCard.append(timerDisplay, el('div', { class: 'inline-controls' }, timerInput,
    button('开始', 'widget-timer-start', system, scope, () => { ui.timer.duration = Math.max(1, Number(timerInput.value)); ui.timer.remaining = ui.timer.duration; ui.timer.endAt = system.time + ui.timer.duration; ui.timer.running = true; ui.timer.fired = false; timerDisplay.textContent = fmtTime(ui.timer.remaining, 0); }, 'btn small primary'),
    button('暂停', 'widget-timer-pause', system, scope, () => { ui.timer.running = false; }, 'btn small'),
    button('重置', 'widget-timer-reset', system, scope, () => { ui.timer.running = false; ui.timer.remaining = ui.timer.duration; timerDisplay.textContent = fmtTime(ui.timer.remaining, 0); }, 'btn small')));
  const stopwatchCard = el('div', { class: 'widget-card' }, el('h3', {}, '秒表'), el('div', { class: 'timer-display stopwatch-display' }, fmtTime(ui.stopwatch.elapsed, 1)), el('div', { class: 'inline-controls' }, button(ui.stopwatch.running ? '暂停' : '开始', 'widget-stopwatch', system, scope, () => { ui.stopwatch.running = !ui.stopwatch.running; ui.stopwatch.last = system.time; ui.refreshWindow(system, win); }, 'btn small primary'), button('归零', 'widget-stopwatch-reset', system, scope, () => { ui.stopwatch.elapsed = 0; ui.stopwatch.running = false; ui.refreshWindow(system, win); }, 'btn small')));
  let note = ''; try { note = system.vfs.read('/Documents/便笺.txt'); } catch {}
  const noteCard = el('div', { class: 'widget-card wide' }, el('h3', {}, '便笺'), el('textarea', { class: 'note-text', dataset: scopeDataset(system, scope, 'widget-note-text'), placeholder: '写点什么…', oninput: () => { note = noteCard.querySelector('textarea').value; } }, note), el('div', { style: { marginTop: '7px', textAlign: 'right' } }, button('保存便笺', 'widget-note-save', system, scope, () => { try { system.vfs.write('/Documents/便笺.txt', note); ui.notify(system, '便笺已保存', 'good'); } catch (e) { ui.toast(system, e.message, 'bad'); } }, 'btn small primary')));
  const clipCard = el('div', { class: 'widget-card' }, el('h3', {}, '剪贴板历史'), el('div', { class: 'widget-list', dataset: scopeDataset(system, scope, 'widget-clipboard-list') }, ...(ui.clipboardHistory.length ? ui.clipboardHistory.map((c) => el('div', { class: 'widget-list-item' }, c.text, el('small', {}, c.type))) : [el('div', { class: 'widget-list-item' }, '复制表格选区或文本后会显示在这里')])));
  const notifications = system.isRoot ? ui.notifications : system.notifications;
  const notifCard = el('div', { class: 'widget-card' }, el('h3', {}, '通知中心'), el('div', { class: 'widget-list', dataset: scopeDataset(system, scope, 'widget-notifications') }, ...(notifications.length ? notifications.slice(-8).reverse().map((n) => el('div', { class: 'widget-list-item' }, n.message, el('small', {}, new Date(n.at).toLocaleTimeString('zh-CN')))) : [el('div', { class: 'widget-list-item' }, '暂无通知')])));
  const quick = el('div', { class: 'widget-card wide' }, el('h3', {}, '快捷设置'), el('div', { class: 'quick-grid' }));
  const tiles = [['wifi', 'Wi-Fi', ui.settings.wifi], ['volume', '音量', ui.settings.volume], ['moon', '专注模式', ui.settings.focusMode], ['notification', '免打扰', ui.settings.dnd]];
  for (const [art, label, on] of tiles) quick.append(el('button', { class: `quick-tile${on ? ' on' : ''}`, onclick: () => { if (label === 'Wi-Fi') ui.settings.wifi = !ui.settings.wifi; if (label === '音量') ui.settings.volume = ui.settings.volume ? 0 : 68; if (label === '专注模式') ui.settings.focusMode = !ui.settings.focusMode; if (label === '免打扰') ui.settings.dnd = !ui.settings.dnd; ui.saveSettings(); ui.refreshWindow(system, win); } }, el('div', { style: { display: 'flex', alignItems: 'center', gap: '6px' } }, icon(art), label), el('b', {}, label === '音量' ? `${ui.settings.volume}%` : on ? '开启' : '关闭')));
  grid.append(clockCard, cal, timerCard, stopwatchCard, noteCard, clipCard, notifCard, quick); app.append(head, grid); container.append(app);
}

function renderBrowser(ui, system, win, container, scope) {
  win.browserViews = win.browserViews || new Map();
  const d = win.data; d.tabs = d.tabs || [{ id: 'tab-1', url: 'about:blank', title: '新标签页', loadState: 'complete' }]; d.activeTabId = d.activeTabId || d.tabs[0].id;
  let app = container.querySelector('.browser-app');
  if (!app) {
    app = el('div', { class: 'browser-app' });
    const tabs = el('div', { class: 'browser-tabs' });
    const nav = el('div', { class: 'browser-nav' });
    const back = el('button', { class: 'icon-btn', dataset: scopeDataset(system, scope, 'browser-back'), 'aria-label': '后退', onclick: () => activeView()?.goBack() }, '‹');
    const forward = el('button', { class: 'icon-btn', dataset: scopeDataset(system, scope, 'browser-forward'), 'aria-label': '前进', onclick: () => activeView()?.goForward() }, '›');
    const reload = el('button', { class: 'icon-btn', dataset: scopeDataset(system, scope, 'browser-reload'), 'aria-label': '刷新', onclick: () => activeView()?.reload() }, '↻');
    const stop = el('button', { class: 'icon-btn', dataset: scopeDataset(system, scope, 'browser-stop'), 'aria-label': '停止加载', onclick: () => activeView()?.stop() }, '■');
    const address = el('input', { class: 'browser-address', dataset: scopeDataset(system, scope, 'browser-address'), placeholder: '输入网址或搜索词', onkeydown: (e) => { if (e.key === 'Enter') navigate(address.value); } });
    const go = button('前往', 'browser-go', system, scope, () => navigate(address.value), 'btn small primary');
    const newTab = el('button', { class: 'icon-btn', dataset: scopeDataset(system, scope, 'browser-new-tab'), 'aria-label': '新建标签', onclick: () => addTab() }, '+');
    const views = el('div', { class: 'browser-views' });
    nav.append(back, forward, reload, stop, address, go); app.append(tabs, nav, views); container.append(app);
  }
  const tabsEl = app.querySelector('.browser-tabs'), viewsEl = app.querySelector('.browser-views'), address = app.querySelector('.browser-address');
  const activeTab = () => d.tabs.find((t) => t.id === d.activeTabId) || d.tabs[0];
  const activeView = () => win.browserViews.get(d.activeTabId);
  function renderTabs() {
    clear(tabsEl);
    for (const tab of d.tabs) {
      const tabEl = el('div', { class: `browser-tab${tab.id === d.activeTabId ? ' active' : ''}`, dataset: scopeDataset(system, scope, 'browser-tab', { tabId: tab.id }), onclick: () => { d.activeTabId = tab.id; renderTabs(); syncViews(); } }, icon('browser'), el('span', {}, tab.title), el('button', { dataset: scopeDataset(system, scope, 'browser-close-tab', { tabId: tab.id }), 'aria-label': '关闭标签', onclick: (e) => { e.stopPropagation(); closeTab(tab.id); } }, '×'));
      tabsEl.append(tabEl);
    }
    tabsEl.append(el('button', { class: 'icon-btn', dataset: scopeDataset(system, scope, 'browser-new-tab'), 'aria-label': '新建标签', onclick: () => addTab() }, '+'));
  }
  function addTab(url = 'about:blank') { const tab = { id: `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`, url, title: url === 'about:blank' ? '新标签页' : url, loadState: url === 'about:blank' ? 'complete' : 'loading' }; d.tabs.push(tab); d.activeTabId = tab.id; renderTabs(); syncViews(); }
  function closeTab(id) { const index = d.tabs.findIndex((t) => t.id === id); if (index < 0) return; win.browserViews.get(id)?.remove(); win.browserViews.delete(id); viewsEl.querySelector(`[data-blank-tab="${id}"]`)?.remove(); viewsEl.querySelector(`[data-error-tab="${id}"]`)?.remove(); d.tabs.splice(index, 1); if (!d.tabs.length) { addTab(); return; } if (d.activeTabId === id) d.activeTabId = d.tabs[Math.max(0, index - 1)].id; renderTabs(); syncViews(); }
  function navigate(value) {
    let url = String(value || '').trim(); if (!url) return;
    if (url !== 'about:blank' && !/^[a-zA-Z][\w+.-]*:/.test(url)) url = `https://${url}`;
    const tab = activeTab(); tab.url = url; tab.title = url; tab.loadState = 'loading'; renderTabs(); syncViews();
  }
  function updateTabsText() { tabsEl.querySelectorAll('.browser-tab').forEach((n) => { const tab = d.tabs.find((t) => t.id === n.dataset.tabId); if (tab) n.querySelector('span').textContent = tab.title; }); }
  function updateLoadState() {
    app.querySelector('.browser-loading')?.remove();
    if (activeTab()?.loadState === 'loading') viewsEl.append(el('div', { class: 'browser-loading' }));
  }
  function showBrowserError(tab, message) {
    const old = viewsEl.querySelector(`[data-error-tab="${tab.id}"]`); old?.remove();
    const error = el('div', { class: 'browser-error', dataset: { errorTab: tab.id } }, icon('browser'), el('b', {}, '网页加载失败'), el('span', {}, message || '网络或站点拒绝了请求'), button('重试', 'browser-retry', system, scope, () => { error.remove(); tab.loadState = 'loading'; win.browserViews.get(tab.id)?.reload(); updateLoadState(); }, 'btn primary'));
    viewsEl.append(error);
  }
  function syncViews() {
    const active = activeTab(); if (!active) return;
    address.value = active.url === 'about:blank' ? '' : active.url;
    for (const tab of d.tabs) {
      let view = win.browserViews.get(tab.id);
      if (!view && tab.url !== 'about:blank') {
        view = document.createElement('webview'); view.className = 'browser-view'; view.setAttribute('allowpopups', ''); view.setAttribute('partition', 'persist:nested-browser'); view.setAttribute('useragent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36');
        view.addEventListener('did-start-loading', () => { tab.loadState = 'loading'; updateLoadState(); });
        view.addEventListener('dom-ready', () => { try { view.setAudioMuted(true); } catch {} });
        view.addEventListener('did-stop-loading', () => { tab.loadState = 'complete'; updateLoadState(); });
        view.addEventListener('page-title-updated', (e) => { tab.title = e.title; updateTabsText(); });
        view.addEventListener('did-navigate', (e) => { tab.url = e.url; view.dataset.navigatedUrl = e.url; if (tab.id === d.activeTabId) address.value = e.url; });
        view.addEventListener('did-navigate-in-page', (e) => { if (e.isMainFrame) { tab.url = e.url; view.dataset.navigatedUrl = e.url; if (tab.id === d.activeTabId) address.value = e.url; } });
        view.addEventListener('new-window', (e) => { e.preventDefault(); addTab(e.url); });
        view.addEventListener('did-fail-load', (e) => { if (e.isMainFrame) { tab.loadState = 'error'; showBrowserError(tab, e.errorDescription); updateLoadState(); } });
        view.dataset.navigatedUrl = tab.url;
        win.browserViews.set(tab.id, view); viewsEl.append(view); view.src = tab.url;
      }
      if (view && tab.url !== 'about:blank' && view.dataset.navigatedUrl !== tab.url) { view.dataset.navigatedUrl = tab.url; view.src = tab.url; }
      if (view) view.classList.toggle('hidden', tab.id !== d.activeTabId || tab.url === 'about:blank');
      let blank = viewsEl.querySelector(`[data-blank-tab="${tab.id}"]`);
      if (tab.url === 'about:blank' && !blank) { blank = el('div', { class: 'browser-view browser-blank', dataset: { blankTab: tab.id } }, el('div', { style: { textAlign: 'center' } }, icon('browser'), el('h2', {}, 'Nested Browser'), el('p', {}, '输入网址开始真实浏览 · 例如 https://www.bilibili.com'))); viewsEl.append(blank); }
      if (blank) { blank.style.display = tab.id === d.activeTabId ? 'grid' : 'none'; blank.classList.toggle('hidden', tab.id !== d.activeTabId); }
      const error = viewsEl.querySelector(`[data-error-tab="${tab.id}"]`); if (error) error.style.display = tab.id === d.activeTabId ? 'flex' : 'none';
    }
    updateTabsText(); updateLoadState();
  }
  renderTabs(); syncViews();
}

function renderPlayer(ui, system, win, container, scope) {
  const d = win.data;
  if (d.error) return container.append(el('div', { class: 'empty-state' }, icon('player'), el('b', {}, '场景加载失败'), d.error));
  const app = el('div', { class: 'player-app' });
  const stage = el('div', { class: 'player-stage' });
  const canvas = el('canvas', { class: 'scene-canvas', dataset: { testid: 'player-view', systemId: scope.systemId, windowId: scope.id, playerWindow: win.id, sourceSystemId: system.id } });
  let drag = null;
  canvas.addEventListener('pointerdown', (event) => { drag = { x: event.clientX, y: event.clientY, theta: d.cameraOrbit.theta, phi: d.cameraOrbit.phi, moved: false }; canvas.setPointerCapture(event.pointerId); });
  canvas.addEventListener('pointermove', (event) => {
    if (!drag) return; const dx = event.clientX - drag.x, dy = event.clientY - drag.y; if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
    if (d.cameraMode === 'orbit') { d.cameraOrbit.theta = drag.theta - dx * .008; d.cameraOrbit.phi = clamp(drag.phi + dy * .006, .18, 1.48); }
  });
  canvas.addEventListener('pointerup', (event) => {
    if (!drag) return; const moved = drag.moved; drag = null;
    if (moved) return; const hit = ui.engine.pick(win, canvas, event.clientX, event.clientY);
    if (hit) { d.selection = `${hit.part} · ${hit.damage > .05 ? `损坏 ${Math.round(hit.damage * 100)}%` : '状态正常'}`; const out = stage.querySelector('[data-testid="player-selection"]'); if (out) out.textContent = d.selection; if (hit.part === '地面' && d.mode === 'rehearsal') { d.rehearsalInputs.heading = Math.round(Math.atan2(hit.point.x - d.flight.pos.x, hit.point.z - d.flight.pos.z) * 180 / Math.PI); const input = stage.querySelector('[data-testid="rehearsal-heading"]') || app.querySelector('[data-testid="rehearsal-heading"]'); if (input) input.value = d.rehearsalInputs.heading; ui.toast(system, `目标航向已设为 ${d.rehearsalInputs.heading}°`, 'good'); } }
  });
  canvas.addEventListener('wheel', (event) => { if (d.cameraMode !== 'orbit') return; event.preventDefault(); d.cameraOrbit.radius = clamp(d.cameraOrbit.radius + event.deltaY * .02, 8, 60); }, { passive: false });
  const overlay = el('div', { class: 'player-overlay' });
  const topline = el('div', { class: 'player-topline' }, el('div', { class: 'player-title-block' }, el('b', {}, d.scene.title || '24 号直升机'), el('small', {}, `${d.mode === 'show' ? '默认演出' : d.mode === 'rehearsal' ? '飞行排演' : '记录回放'} · ${d.scene.weather || '日落薄雾'} · 30 fps`)), el('div', { class: 'player-telemetry' }, el('div', {}, el('small', {}, '高度'), el('b', { class: 'tele-altitude' }, '0.0 m')), el('div', {}, el('small', {}, '旋翼'), el('b', { class: 'tele-rotor' }, '0%')), el('div', {}, el('small', {}, '状态'), el('b', { class: 'tele-state' }, '待机'))));
  const selection = el('div', { class: 'player-selection', dataset: scopeDataset(system, scope, 'player-selection') }, d.selection || '点击直升机部件查看名称与损坏状态');
  const pausedCover = el('div', { class: `player-paused-cover${d.playing ? '' : ' show'}` }, icon('play'));
  overlay.append(topline, selection, pausedCover); stage.append(canvas, overlay);
  const controls = el('div', { class: 'player-controls' });
  const progress = el('div', { class: 'player-progress-row' }, el('input', { type: 'range', min: 0, max: d.duration, step: .01, value: d.position, class: 'player-seek', dataset: scopeDataset(system, scope, 'player-seek'), oninput: () => seekTo(Number(progress.querySelector('.player-seek').value)) }), el('span', { class: 'player-time', dataset: scopeDataset(system, scope, 'player-time') }, `${fmtTime(d.position)} / ${fmtTime(d.duration)}`));
  const row = el('div', { class: 'player-button-row' });
  row.append(
    button(d.playing ? '暂停' : '播放', d.playing ? 'player-pause' : 'player-play', system, scope, () => playerCommand({ type: d.playing ? 'pause' : 'play' }), 'btn primary'),
    button('停止', 'player-stop', system, scope, () => playerCommand({ type: 'stop' }), 'btn small'),
    button('逐帧', 'player-step', system, scope, () => playerCommand({ type: 'step' }), 'btn small'),
    button(d.loop ? '循环 开' : '循环 关', 'player-loop', system, scope, () => playerCommand({ type: 'loop', value: !d.loop }), 'btn small'),
    el('span', { class: 'spacer' }),
    el('select', { class: 'player-rate', dataset: scopeDataset(system, scope, 'player-rate'), onchange: () => playerCommand({ type: 'rate', value: Number(row.querySelector('.player-rate').value) }) }, ...[.25, .5, 1, 1.5, 2, 4].map((v) => el('option', { value: v, selected: d.rate === v }, `${v}×`))),
    el('select', { class: 'player-rate', style: { width: '92px' }, dataset: scopeDataset(system, scope, 'player-camera'), onchange: () => playerCommand({ type: 'camera', value: row.querySelector('.player-camera').value }) }, ...[['show', '演出镜头'], ['follow', '跟随镜头'], ['orbit', '自由环绕']].map(([v, label]) => el('option', { value: v, selected: d.cameraMode === v }, label))),
    button('打开场景', 'player-open', system, scope, async () => { const path = await ui.prompt(system, '打开场景资源', '输入 .scene 文件路径', '/Demo/helicopter-24.scene'); if (path) { try { const next = system.vfs.readJSON(path); d.scene = next; d.scenePath = path; d.duration = next.duration || 15; d.position = 0; d.frameTime = 0; d.mode = 'show'; d.playing = false; d.frame = null; ui.engine.release(win.id); ui.refreshWindow(system, win); } catch (e) { ui.toast(system, e.message, 'bad'); } } }, 'btn small')
  );
  controls.append(progress, row);
  const rehearsal = el('div', { class: `rehearsal-panel${d.mode === 'rehearsal' ? ' open' : ''}` });
  const wind = el('input', { type: 'number', step: .5, value: d.rehearsalInputs.wind, dataset: scopeDataset(system, scope, 'rehearsal-wind'), oninput: () => { d.rehearsalInputs.wind = Number(wind.value); } });
  const heading = el('input', { type: 'number', value: d.rehearsalInputs.heading, dataset: scopeDataset(system, scope, 'rehearsal-heading'), oninput: () => { d.rehearsalInputs.heading = Number(heading.value); } });
  const fault = el('input', { type: 'number', step: .5, value: d.rehearsalInputs.faultTime, dataset: scopeDataset(system, scope, 'rehearsal-fault'), oninput: () => { d.rehearsalInputs.faultTime = Number(fault.value); } });
  rehearsal.append(field('风 m/s', wind), field('目标航向 °', heading), field('故障时刻 s', fault), field('飞控程序', el('button', { class: 'btn', dataset: scopeDataset(system, scope, 'rehearsal-controller'), onclick: () => ui.openEditor(system, '/System/flight-control.os') }, '查看 / 修改')), button('保存记录', 'rehearsal-save', system, scope, () => saveRecord(), 'btn small'), button('打开记录', 'rehearsal-load', system, scope, () => loadRecord(), 'btn small'));
  const modes = el('div', { class: 'toolbar', style: { minHeight: '38px' } }, button('默认演出', 'player-show', system, scope, () => { stopController(); d.mode = 'show'; d.duration = d.scene.duration || 15; d.position = 0; d.playing = false; d.frame = system.samplePlayer(win); ui.refreshWindow(system, win); }, 'btn small'), button('开始飞行排演', 'rehearsal-start', system, scope, () => startRehearsal(), 'btn small accent'), button('从记录位置续演', 'rehearsal-continue', system, scope, () => continueRecord(), 'btn small'), el('span', { class: 'spacer' }), el('span', { class: 'pill' }, `系统时间 ${system.time.toFixed(1)}s`));
  app.append(stage, controls, modes, rehearsal); container.append(app);
  function updateReadouts() { const time = app.querySelector('.player-time'); if (time) time.textContent = `${fmtTime(d.position)} / ${fmtTime(d.duration)}`; const seek = app.querySelector('.player-seek'); if (seek) seek.value = d.position; const cover = app.querySelector('.player-paused-cover'); if (cover) cover.classList.toggle('show', !d.playing); }
  function stopController() { if (d.flightControllerPid) system.endProcess(d.flightControllerPid); d.flightControllerPid = null; }
  function playerCommand(op) {
    if (system.effectivelyPaused) { ui.toast(system, '所属子系统已暂停，播放器控制不可用', 'warn'); return; }
    const program = [...system.processes.values()].find((p) => p.kind === 'player-program' && !['ended', 'error'].includes(p.state));
    if (program) system.sendMessage(program.id, { windowId: win.id, op }, 'system');
    else system.applyPlayerOp(win, op);
    updateReadouts();
  }
  function seekTo(value) { playerCommand({ type: 'seek', value }); }
  function startRehearsal() {
    const current = clone(d.frame || { pos: { x: -18, y: 2.2, z: 8 }, vel: { x: 0, y: 0, z: 0 }, rot: { pitch: 0, roll: 0, yaw: .4 }, rotor: 0, controls: { collective: .52, pitch: 0, roll: 0, yaw: 0 }, crashed: false, faulted: false, damage: 0 });
    d.mode = 'rehearsal'; d.duration = 60; d.position = 0; d.rehearsalElapsed = 0; d.playing = true; d.lastPhysicsTime = system.time; d.lastTickTime = system.time;
    d.flight = { ...current, t: 0, vel: current.vel || { x: 0, y: 0, z: 0 }, angVel: current.angVel || { pitch: 0, roll: 0, yaw: 0 }, controls: current.controls || { collective: .52, pitch: 0, roll: 0, yaw: 0 }, controlsTimestamp: system.time, crashed: !!current.crashed, faulted: !!current.faulted, damage: current.damage || 0 };
    d.record = { format: 'nested-flight-record-1', scenePath: d.scenePath, scene: clone(d.scene), initial: clone(d.flight), inputs: clone(d.rehearsalInputs), samples: [], duration: 60 };
    stopController();
    d.flightControllerPid = system.startProgram('/System/flight-control.os', { kind: 'flight', name: '飞控程序', serviceState: { playerWindowId: win.id } });
    ui.notify(system, '飞行排演开始：从当前画面连续接管，飞控进程正在竞争执行预算', 'good'); ui.refreshWindow(system, win);
  }
  async function saveRecord() {
    if (!d.record) { ui.toast(system, '请先开始飞行排演', 'warn'); return; }
    const path = await ui.prompt(system, '保存排演记录', '输入 .record 文件路径', `/Records/排演-${Date.now()}.record`); if (!path) return;
    d.record.duration = Math.max(d.rehearsalElapsed, .1); d.record.inputs = clone(d.rehearsalInputs);
    try { system.vfs.write(path, JSON.stringify(d.record)); ui.notify(system, `排演记录已保存：${path}`, 'good'); } catch (e) { ui.toast(system, e.message, 'bad'); }
  }
  async function loadRecord() {
    const path = await ui.prompt(system, '打开排演记录', '输入 .record 文件路径', `/Records/排演.record`); if (!path) return;
    try { stopController(); const record = system.vfs.readJSON(path); d.record = record; d.scene = record.scene || d.scene; d.scenePath = record.scenePath || d.scenePath; d.mode = 'record'; d.duration = record.duration || Math.max(.1, record.samples.at(-1)?.t || 1); d.position = 0; d.frameTime = 0; d.playing = false; d.frame = system.samplePlayer(win); ui.engine.release(win.id); ui.refreshWindow(system, win); }
    catch (e) { ui.toast(system, e.message, 'bad'); }
  }
  function continueRecord() {
    if (!d.record?.samples?.length) { ui.toast(system, '请先打开一份排演记录', 'warn'); return; }
    const sample = system.sampleRecord(d.record, d.position); d.mode = 'rehearsal'; d.flight = clone(sample); d.flight.controlsTimestamp = system.time; d.flight.controlEvents = [{ time: system.time, controls: clone(d.flight.controls || { collective: .52, pitch: 0, roll: 0, yaw: 0 }) }]; d.rehearsalElapsed = d.position; d.rehearsalInputs = clone(d.record.inputs || d.rehearsalInputs); d.duration = Math.max(60, d.record.duration || 60); d.playing = true; d.lastPhysicsTime = system.time;
    d.record = clone(d.record); d.record.samples = d.record.samples.filter((s) => s.t <= d.position); stopController(); d.flightControllerPid = system.startProgram('/System/flight-control.os', { kind: 'flight', name: '飞控程序', serviceState: { playerWindowId: win.id } }); ui.refreshWindow(system, win);
  }
  updateReadouts();
}

function renderCharts(ui, system, win, container, scope) {
  const d = win.data;
  const app = el('div', { class: 'charts-app' });
  const sources = ui.getRootWorkbooks();
  const source = el('select', { dataset: scopeDataset(system, scope, 'chart-source'), onchange: () => { d.docId = source.value; } }, el('option', { value: '' }, '选择已打开的工作簿'), ...sources.map((s) => el('option', { value: s.id, selected: d.docId === s.id }, `${s.title} · ${s.path}`)));
  if (d.docId && !sources.some((s) => s.id === d.docId)) source.append(el('option', { value: d.docId, selected: true }, `${d.sourceTitle || d.docId}（当前缓存）`));
  const range = el('input', { value: d.range, dataset: scopeDataset(system, scope, 'chart-range'), onchange: () => { d.range = range.value.toUpperCase(); } });
  const label = el('input', { value: d.labelColumn, maxlength: 2, dataset: scopeDataset(system, scope, 'chart-label-column'), onchange: () => { d.labelColumn = label.value.toUpperCase(); } });
  const series = el('input', { value: d.seriesColumns.join(','), dataset: scopeDataset(system, scope, 'chart-series'), onchange: () => { d.seriesColumns = series.value.toUpperCase().split(/[,，]/).map((s) => s.trim()).filter(Boolean).slice(0, 4); } });
  const connectBar = el('div', { class: 'chart-connect-bar' }, field('根系统工作簿', source), field('矩形区域', range), field('标签列', label), field('数值列（逗号分隔）', series), button('连接', 'chart-connect', system, scope, () => { d.range = range.value.toUpperCase(); d.labelColumn = label.value.toUpperCase(); d.seriesColumns = series.value.toUpperCase().split(/[,，]/).map((s) => s.trim()).filter(Boolean).slice(0, 4); ui.connectChart(system, win); }, 'btn primary'), button('断开', 'chart-disconnect', system, scope, () => ui.disconnectChart(system, win), 'btn small'));
  const stateText = { connecting: '正在接收初始数据', connected: '已连接', disconnected: '未连接', restored: '已恢复，待重新连接', 'source-closed': '源工作簿已关闭' }[d.connectionState] || d.connectionState;
  const typeSelect = el('select', { class: 'player-rate', dataset: scopeDataset(system, scope, 'chart-type'), onchange: () => { d.chartType = typeSelect.value; ui.refreshWindow(system, win); } }, el('option', { value: 'bar', selected: d.chartType === 'bar' }, '分组柱状图'), el('option', { value: 'line', selected: d.chartType === 'line' }, '折线图'));
  const meta = el('div', { class: 'chart-meta' }, el('span', { class: `pill ${d.connectionState === 'connected' ? 'good' : d.connectionState === 'restored' ? 'warn' : ''}` }, stateText), el('span', {}, d.sourceTitle || '尚未建立数据连接'), el('span', {}, `选区 ${d.range}`), el('span', {}, `已处理版本 ${d.processedVersion}`), el('span', { class: 'spacer' }), el('span', {}, '图表类型'), typeSelect, button(d.showTable ? '隐藏数据表' : '数据表', 'chart-table', system, scope, () => { d.showTable = !d.showTable; ui.refreshWindow(system, win); }, 'btn small'));
  const stage = el('div', { class: 'chart-stage' });
  app.append(connectBar, meta, stage); container.append(app); renderChartStage(ui, system, win, stage, scope);
}

function chartData(d) {
  if (!d.data?.values?.length) return null;
  const addresses = rangeAddresses(d.range); const cols = [...new Set(addresses.map((a) => parseAddress(a).col))].sort((a, b) => a - b); const rows = [...new Set(addresses.map((a) => parseAddress(a).row))].sort((a, b) => a - b);
  const map = new Map(d.data.values.map((v) => [v.address, v.value])); const labelCol = parseAddress(`${d.labelColumn}1`)?.col ?? cols[0];
  const categories = [], series = d.seriesColumns.map((col) => ({ name: `${col} 列`, color: CHART_COLORS[d.seriesColumns.indexOf(col) % CHART_COLORS.length], values: [] }));
  for (const r of rows.slice(1)) { categories.push(String(map.get(addressOf(labelCol, r)) ?? `第 ${r + 1} 行`)); for (let i = 0; i < d.seriesColumns.length; i++) { const c = parseAddress(`${d.seriesColumns[i]}1`)?.col; const value = Number(map.get(addressOf(c, r))); series[i].values.push(Number.isFinite(value) ? value : 0); } }
  return { categories, series };
}

function renderChartStage(ui, system, win, stage, scope) {
  clear(stage); const d = win.data; const data = chartData(d);
  if (!data) { stage.append(el('div', { class: 'chart-empty' }, icon('charts'), el('b', {}, '把表格变成实时图表'), '选择根系统工作簿与矩形区域，然后建立显式数据连接。')); return; }
  let display = data;
  if (d.transitioning && d.previousData) {
    const prev = chartData({ ...d, data: d.previousData }); if (prev?.categories?.length === data.categories.length) { const k = clamp((system.time - d.transitionStart) / .35, 0, 1); display = { categories: data.categories, series: data.series.map((s, i) => ({ ...s, values: s.values.map((v, j) => (prev.series[i]?.values[j] ?? 0) * (1 - k) + v * k) })) }; }
  }
  const heading = el('div', { class: 'chart-heading' }, el('div', {}, el('h3', {}, d.sourceTitle || '实时图表'), el('p', {}, `${d.range} · ${d.chartType === 'bar' ? '分组柱状图' : '折线图'} · 版本 ${d.processedVersion}`)), display.series.length >= 2 ? el('div', { class: 'chart-legend' }, ...display.series.map((s) => el('span', {}, el('i', { style: { background: s.color } }), s.name))) : null);
  const svg = svgEl('svg', { viewBox: '0 0 760 350', class: 'chart-svg', role: 'img', 'aria-label': `${d.sourceTitle} ${d.range} 图表` });
  const W = 760, H = 350, m = { l: 58, r: 24, t: 20, b: 48 }, pw = W - m.l - m.r, ph = H - m.t - m.b;
  const all = display.series.flatMap((s) => s.values); let max = Math.max(1, ...all), min = Math.min(0, ...all); const rough = max - min || 1; max += rough * .12; if (min < 0) min -= rough * .08;
  const y = (v) => m.t + ph - ((v - min) / (max - min)) * ph;
  for (let i = 0; i <= 4; i++) { const value = min + (max - min) * i / 4, yy = y(value); svg.append(svgEl('line', { x1: m.l, x2: W - m.r, y1: yy, y2: yy, stroke: '#e1e6ef', 'stroke-width': 1 })); svg.append(svgEl('text', { x: m.l - 9, y: yy + 3, 'text-anchor': 'end', fill: '#69768c', 'font-size': 10 }, Math.round(value))); }
  svg.append(svgEl('line', { x1: m.l, x2: W - m.r, y1: y(0), y2: y(0), stroke: '#c3cbd8', 'stroke-width': 1 }));
  const band = pw / Math.max(1, display.categories.length); const x = (i) => m.l + band * (i + .5);
  display.categories.forEach((cat, i) => svg.append(svgEl('text', { x: x(i), y: H - 20, 'text-anchor': 'middle', fill: '#69768c', 'font-size': 10 }, cat.length > 10 ? cat.slice(0, 9) + '…' : cat)));
  const tooltip = el('div', { class: 'chart-tooltip' }); stage.append(tooltip);
  if (d.chartType === 'bar') {
    display.series.forEach((s, si) => s.values.forEach((v, i) => {
      const width = Math.min(24, Math.max(4, band / display.series.length - 2)); const bx = x(i) + (si - (display.series.length - 1) / 2) * (width + 2) - width / 2; const by = y(v), bh = Math.abs(y(0) - by);
      const rect = svgEl('rect', { x: bx, y: Math.min(by, y(0)), width, height: Math.max(1, bh), rx: 3, fill: s.color, 'data-index': i });
      svg.append(rect);
    }));
  } else {
    display.series.forEach((s) => { const points = s.values.map((v, i) => `${x(i)},${y(v)}`).join(' '); svg.append(svgEl('polyline', { points, fill: 'none', stroke: s.color, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' })); s.values.forEach((v, i) => svg.append(svgEl('circle', { cx: x(i), cy: y(v), r: 4, fill: s.color, stroke: '#fbfcfe', 'stroke-width': 2, 'data-index': i }))); });
    const last = display.series[0]; if (last?.values.length) { const i = last.values.length - 1; svg.append(svgEl('text', { x: x(i) - 4, y: y(last.values[i]) - 9, 'text-anchor': 'end', fill: '#46536a', 'font-size': 10, 'font-weight': 600 }, last.values[i])); }
  }
  display.categories.forEach((cat, i) => {
    const hit = svgEl('rect', { x: x(i) - band / 2, y: m.t, width: band, height: ph, fill: 'transparent', 'data-index': i, tabindex: 0 });
    hit.addEventListener('pointerenter', (event) => { const rect = stage.getBoundingClientRect(); tooltip.style.display = 'block'; tooltip.style.left = `${clamp(event.clientX - rect.left + 10, 8, rect.width - 160)}px`; tooltip.style.top = `${clamp(event.clientY - rect.top - 70, 8, rect.height - 90)}px`; clear(tooltip); tooltip.append(el('b', {}, cat), ...display.series.map((s) => el('div', {}, el('span', {}, s.name), el('strong', {}, s.values[i])))); svg.querySelectorAll('.chart-crosshair').forEach((n) => n.remove()); svg.append(svgEl('line', { class: 'chart-crosshair', x1: x(i), x2: x(i), y1: m.t, y2: m.t + ph, stroke: '#9aa9c3', 'stroke-width': 1 })); });
    hit.addEventListener('pointerleave', () => { tooltip.style.display = 'none'; svg.querySelectorAll('.chart-crosshair').forEach((n) => n.remove()); });
    hit.addEventListener('click', () => { d.selectedIndex = i; renderChartStage(ui, system, win, stage, scope); });
    svg.append(hit);
  });
  stage.append(heading, svg, tooltip);
  if (d.showTable) { const table = el('table', { class: 'chart-table' }); table.append(el('thead', {}, el('tr', {}, el('th', {}, '项目'), ...display.series.map((s) => el('th', {}, s.name))))); const tbody = el('tbody'); display.categories.forEach((cat, i) => tbody.append(el('tr', {}, el('td', {}, cat), ...display.series.map((s) => el('td', {}, s.values[i]))))); table.append(tbody); stage.append(table); }
}

function renderSystems(ui, system, win, container, scope) {
  const app = el('div', { class: 'systems-app' });
  const toolbar = el('div', { class: 'toolbar' }, button('创建直属子系统', 'system-new', system, scope, () => ui.createChild(system), 'btn primary'), el('span', { class: 'spacer' }), el('span', { class: 'pill' }, `全局顺序 inner-${ui.innerCounter}`), button('导入快照', 'snapshot-import', system, scope, async () => { const file = await window.desktopHost.openFile(); if (file) { try { const snap = JSON.parse(file.content); ui.importSnapshot(system, snap); } catch (e) { ui.toast(system, e.message, 'bad'); } } }, 'btn small'));
  const overview = el('div', { class: 'systems-overview' }, el('div', { class: 'system-stat' }, el('small', {}, '当前层级'), el('b', {}, system.depth)), el('div', { class: 'system-stat' }, el('small', {}, '直属子系统'), el('b', {}, system.children.length)), el('div', { class: 'system-stat' }, el('small', {}, '本系统预算'), el('b', {}, system.budget)));
  const tree = el('div', { class: 'systems-tree' });
  function node(s, isRoot = false) {
    const box = el('div', { class: 'system-node', dataset: { targetSystemId: s.id } });
    const head = el('div', { class: 'system-node-head' }, icon('systems'), el('div', { class: 'system-node-title' }, el('b', {}, `${s.name} · ${s.id}`), el('small', {}, `父系统 ${s.parentId || '无'} · 层级 ${s.depth} · 虚拟时间 ${s.time.toFixed(1)}s · ${s.displayState}`)));
    if (!isRoot) head.append(el('span', { class: `pill ${s.displayState === 'running' ? 'good' : s.displayState === 'paused' ? 'warn' : 'bad'}` }, s.displayState));
    box.append(head);
    if (!isRoot) {
      const controls = el('div', { class: 'system-node-controls' });
      controls.append(
        button('暂停', 'system-pause', system, scope, () => ui.pauseSystem(s), 'btn small', { targetSystemId: s.id }),
        button('继续', 'system-resume', system, scope, () => ui.resumeSystem(s), 'btn small', { targetSystemId: s.id }),
        button('单步 0.1s', 'system-step', system, scope, () => ui.singleStepSystem(s), 'btn small', { targetSystemId: s.id }),
        el('select', { class: 'player-rate', style: { width: '62px' }, dataset: { testid: 'system-rate', systemId: scope.systemId, windowId: scope.id, targetSystemId: s.id }, onchange: () => { s.rate = Number(controls.querySelector('.player-rate').value); ui.updateWatermark(s.id); } }, ...[.5, 1, 2, 4].map((v) => el('option', { value: v, selected: s.rate === v }, `${v}×`))),
        button('重启', 'system-restart', system, scope, () => ui.restartSystem(s), 'btn small', { targetSystemId: s.id }),
        button('关闭', 'system-close', system, scope, () => ui.confirm(system, '关闭子系统', `停止 ${s.name} 及全部后代？`).then((ok) => { if (ok) ui.closeSystem(s); }), 'btn small danger', { targetSystemId: s.id }),
        button('快照', 'system-snapshot', system, scope, () => ui.createSnapshot(s), 'btn small', { targetSystemId: s.id }),
        button('内核源文件', 'kernel-open', system, scope, () => ui.openEditor(system, s.kernelPath), 'btn small', { targetSystemId: s.id })
      );
      box.append(controls);
      const snaps = ui.listSnapshots(system, s.id);
      if (snaps.length) { const list = el('div', { class: 'snapshot-list' }); for (const snap of snaps.slice(-4)) list.append(el('div', { class: 'snapshot-item' }, icon('snapshot'), el('span', {}, snap.name), button('恢复', 'snapshot-restore', system, scope, () => ui.restoreSnapshot(s, snap.snapshot, snap.name), 'btn small', { targetSystemId: s.id }), button('分叉', 'snapshot-fork', system, scope, () => ui.forkSnapshot(system, snap.snapshot), 'btn small', { targetSystemId: s.id }))); box.append(list); }
      box.append(el('div', { class: 'kernel-source-row' }, '内核程序：', el('code', {}, s.kernelPath), el('span', {}, `调度 ${s.config.scheduler} · quantum ${s.config.quantum} · 消息 ${s.config.messageRule}`)));
    }
    if (s.children.length) { const children = el('div', { class: 'system-node children' }); for (const c of s.children) children.append(node(c)); box.append(children); }
    return box;
  }
  tree.append(node(system, true)); app.append(toolbar, overview, tree); container.append(app);
}

function renderHelp(ui, system, win, container, scope) {
  const app = el('div', { class: 'help-app' });
  app.append(el('h1', {}, 'Nested OS 操作说明'), el('p', { class: 'lead' }, '这是一个由程序驱动的递归图形操作系统。根系统由宿主直接实现；每个非根系统的内核、窗口管理、文件、播放器与图表服务都是其文件系统中的程序，在父系统承载进程的实际预算内运行。'));
  app.append(el('h2', {}, '1. 桌面与窗口'), el('p', {}, '双击桌面图标打开应用，单击选中。标题栏可拖动，双击最大化，拖到左右边缘半屏贴靠；八个边缘可缩放。任务栏可切换、最小化与恢复。右键桌面或文件显示对应系统菜单。嵌套桌面始终裁剪在父系统窗口内。'));
  app.append(el('h2', {}, '2. 递归系统树'), el('p', {}, '在任意层打开“子系统”或开始菜单的“子系统管理”，点击“创建直属子系统”。实例按全局顺序命名为 inner-1、inner-2。可暂停、继续、单步、调速、重启、关闭、保存快照、恢复与分叉。暂停覆盖整棵子树；单步固定推进 0.1 秒逻辑时间。重启会重新读取父系统中的内核源文件，但保留文件。'));
  app.append(el('h2', {}, '3. 程序格式与系统接口'), el('p', {}, '程序是纯文本 .os 文件，由内置编译器解析为指令表，不使用 eval 或 Function。支持变量、四则运算、比较、逻辑、数组、对象、函数、条件、循环、return、break 与 continue。进程主循环可用 sleep 让出执行权；不主动等待的循环也会被按额度调度。'));
  app.append(el('pre', {}, `var total = 0
var i = 0
while (i < 20) {
  total = total + i
  i = i + 1
  report("total=" + total)
}
sleep(0.1)`));
  const api = [
    ['get_time()', '读取所属系统虚拟时间（秒）'], ['sleep(seconds)', '等待所属系统虚拟时间'], ['self()', '取得自身进程身份'], ['start(path)', '启动本系统程序文件并返回 PID'], ['end(pid)', '结束指定进程'], ['send(pid, value)', '发送消息的独立副本，返回投递结果'], ['recv()', '等待并接收下一条消息'], ['file_read(path) / file_write(path, text)', '读写本系统虚拟文件系统'], ['submit(data)', '向显示设备提交可复制的二维或场景数据'], ['syscall(name, ...args)', '调用内核分发服务'], ['register(name, functionName)', '在内核中注册自定义系统调用'], ['report(text)', '写程序输出'], ['sensor() / control(value)', '仅飞控进程可用，读取传感器并写入总距、俯仰、横滚、偏航']
  ];
  const grid = el('div', { class: 'help-grid' }); for (const [name, desc] of api) grid.append(el('div', { class: 'help-card' }, el('b', {}, el('code', {}, name)), el('p', {}, desc))); app.append(grid);
  app.append(el('h2', {}, '4. 修改内核与应用规则'), el('p', {}, '每个子系统的内核源文件位于父系统的 /System/kernels/inner-N.kernel，也可从子系统管理点击“内核源文件”打开。修改 quantum、scheduler、grantRatio、messageRule、fileSort、windowRule、hitRule 或 chartRule 后点“重启”。调度策略会改变实际进展；文件排序会改变文件列表；窗口规则会改变焦点行为。可用 func 与 register 增加系统调用，例如：'), el('pre', {}, `func custom_double(x) { return x * 2 }
syscall("register", "custom.double", "custom_double")
// 其他程序可调用：syscall("custom.double", 21)`));
  app.append(el('h2', {}, '5. 预算、内存与存储'), el('p', {}, '每个 0.1 秒宿主逻辑步中，内核、服务进程、用户程序与直属子系统承载进程竞争本系统预算。额度是上限，不是额外预算。父系统把剩余预算按 grantRatio 拨付给子系统，逐级递减。工作按明确逻辑单位计费，预算不足时保留进度。内存与存储也逐级拨付，配额不足会返回可处理的错误。Chromium 网页执行与宿主实际光栅化不计入自定义指令。'));
  app.append(el('h2', {}, '6. 文件与工作簿'), el('p', {}, '每个系统有独立目录树。文件管理器支持导航、新建、重命名、复制、粘贴、删除与恢复；文件可拖到任意层文件管理器，目标获得独立副本。工作簿使用 JSON 格式：format 为 nested-sheet-1，cells 是地址到原始值或公式的映射，formats 保存基本格式。公式支持四则运算、括号、单元格与区域引用、SUM，并检测除零、无效引用和循环依赖。'));
  app.append(el('h2', {}, '7. 实时图表与投送'), el('p', {}, '在子系统打开“图表工作台”，选择根系统已打开工作簿、矩形区域、标签列与数值列，点击连接。每次单元格提交、粘贴、撤销或重做并完成公式重算后，都会发布完整选区副本。断连保留最后数据。播放器与图表标题栏的投送按钮可选择任一祖先桌面。投送外框归目标系统，内容、计算与输入归源系统；最小化源窗口不停止投送，暂停源系统会冻结内容并禁用控件。'));
  app.append(el('h2', {}, '8. 直升机场景与飞行排演'), el('p', {}, '场景 /Demo/helicopter-24.scene 是独立 JSON 数据，包含地形、停机坪、障碍、材质、部件、相机、飞行时序与撞击时刻。默认演出 15 秒，30 fps，可播放、暂停、逐帧、跳转、调速、循环和切换镜头。排演读取同一资源，机体按虚拟时间连续演化，飞控程序 /System/flight-control.os 通过 sensor/control 竞争预算。风、目标航向与故障时机实时生效。记录保存实际输入、控制时序与状态样本，可回放、跳转和从任意位置续演。'));
  app.append(el('pre', {}, `{
  "format": "nested-scene-1",
  "title": "最小场景",
  "duration": 3,
  "terrain": {"size": 40, "amplitude": 0.5},
  "pads": [{"name":"停机坪","x":0,"z":0,"radius":4}],
  "obstacles": [],
  "helicopter": {"body":"#6f46d8","accent":"#ffd166","number":"24"},
  "flightPath": [{"t":0,"x":0,"y":2,"z":0,"yaw":0},{"t":3,"x":0,"y":4,"z":0,"yaw":0}],
  "crashTime": 99,
  "camera": {"fov":43}
}`));
  app.append(el('h2', {}, '9. 快照、恢复与分叉'), el('p', {}, '快照保存选定子树及全部后代的系统树、内核运行状态、进程、变量、消息、未完成工作、虚拟时间、文件、桌面、播放器、排演、图表缓存与随机状态。宿主图形对象不进入快照，恢复后从系统状态重建。恢复只改变选定子树；范围外投送外框保持位置。分叉使用新实例身份，数据连接进入“已恢复，待重新连接”。快照可下载到本机，也可通过子系统管理导入。'));
  app.append(el('h2', {}, '10. 自动化约定'), el('p', {}, 'window.bench.version 为 1；ready() 等待桌面可操作；reset() 在当前数据目录恢复初态；inspect() 返回 systems、windows、browsers、players、charts 与 projections。关键控件具有 data-testid、data-system-id、data-window-id。启动参数支持 --data-dir、--width、--height 与 --remote-debugging-port。'));
  container.append(app);
}

export function renderProjection(ui, targetSystem, targetWin, container) {
  clear(container);
  const sourceSystem = ui.systems.get(targetWin.projection.sourceSystemId), sourceWin = sourceSystem?.windows.get(targetWin.projection.sourceWindowId);
  const app = el('div', { class: 'projection-app' });
  const banner = el('div', { class: 'projection-banner' }, icon('project'), el('span', {}, `来源 ${targetWin.projection.sourceSystemId} · ${APP_META_NAME(targetWin.projection.sourceAppId)} · ${targetWin.projection.sourceWindowId}`), el('span', { class: 'spacer' }), el('span', {}, '外框归目标桌面 · 内容与输入归源系统'));
  const body = el('div', { class: 'projection-body' });
  const disabled = el('div', { class: 'projection-disabled' });
  app.append(banner, body, disabled);
  if (!sourceSystem || !sourceWin) body.append(el('div', { class: 'empty-state' }, '源窗口已不存在'));
  else renderApp(ui, sourceSystem, sourceWin, body, { scopeWin: targetWin });
  container.append(app);
}
function APP_META_NAME(id) { return ({ player: '三维场景播放器', charts: '图表工作台' })[id] || id; }

export function handleAppKey(ui, system, win, event) {
  const mod = event.ctrlKey || event.metaKey;
  const typing = event.target instanceof HTMLElement && (event.target.matches('input, textarea, select') || event.target.isContentEditable);
  if (typing && !mod) return;
  if (win.appId === 'editor' && mod && event.key.toLowerCase() === 's') { event.preventDefault(); const b = ui.windowViews.get(win.id)?.content.querySelector('[data-testid="editor-save"]'); b?.click(); }
  if (win.appId === 'spreadsheet') {
    if (mod && event.key.toLowerCase() === 's') { event.preventDefault(); ui.saveWorkbook(system, win); }
    if (mod && event.key.toLowerCase() === 'c') { event.preventDefault(); ui.windowViews.get(win.id)?.content.querySelector('[data-testid="sheet-copy"]')?.click(); }
    if (mod && event.key.toLowerCase() === 'v') { event.preventDefault(); ui.windowViews.get(win.id)?.content.querySelector('[data-testid="sheet-paste"]')?.click(); }
    if (mod && event.key.toLowerCase() === 'z') { event.preventDefault(); ui.windowViews.get(win.id)?.content.querySelector(`[data-testid="sheet-${event.shiftKey ? 'redo' : 'undo'}"]`)?.click(); }
  }
  if (win.appId === 'player' && event.code === 'Space') { event.preventDefault(); const b = ui.windowViews.get(win.id)?.content.querySelector(`[data-testid="player-${win.data.playing ? 'pause' : 'play'}"]`); b?.click(); }
  if (win.appId === 'browser') {
    if (mod && event.key.toLowerCase() === 'w') { event.preventDefault(); ui.windowViews.get(win.id)?.content.querySelector('[data-testid="browser-close-tab"]')?.click(); }
    if (mod && event.key.toLowerCase() === 't') { event.preventDefault(); ui.windowViews.get(win.id)?.content.querySelector('[data-testid="browser-new-tab"]')?.click(); }
    if (mod && event.key.toLowerCase() === 'l') { event.preventDefault(); ui.windowViews.get(win.id)?.content.querySelector('[data-testid="browser-address"]')?.focus(); }
  }
}

export function updateAppDynamic(ui, system, win) {
  if (win.appId === 'player') {
    const views = [ui.windowViews.get(win.id)].filter(Boolean);
    for (const wv of views) {
      const d = win.data, app = wv.content.querySelector('.player-app'); if (!app) continue;
      const time = app.querySelector('.player-time'); if (time) time.textContent = `${fmtTime(d.position)} / ${fmtTime(d.duration)}`;
      const seek = app.querySelector('.player-seek'); if (seek && document.activeElement !== seek) seek.value = d.position;
      const alt = app.querySelector('.tele-altitude'), rotor = app.querySelector('.tele-rotor'), state = app.querySelector('.tele-state');
      if (alt) alt.textContent = `${(d.frame?.pos?.y || 0).toFixed(1)} m`; if (rotor) rotor.textContent = `${Math.round(clamp((d.frame?.rotor || 0) / 30 * 100, 0, 100))}%`; if (state) state.textContent = d.frame?.crashed ? '已坠毁' : d.frame?.warning ? '故障征兆' : d.playing ? '飞行中' : '已暂停';
      const cover = app.querySelector('.player-paused-cover'); if (cover) cover.classList.toggle('show', !d.playing);
      const playButton = app.querySelector('[data-testid="player-play"], [data-testid="player-pause"]');
      if (playButton) { const wanted = d.playing ? 'player-pause' : 'player-play'; if (playButton.dataset.testid !== wanted) { playButton.dataset.testid = wanted; playButton.textContent = d.playing ? '暂停' : '播放'; } }
    }
  }
  if (win.appId === 'charts' && win.data.transitioning && system.time - win.data.transitionStart < .4) {
    for (const wv of [ui.windowViews.get(win.id)]) { const stage = wv?.content.querySelector('.chart-stage'); if (stage) renderChartStage(ui, system, win, stage, wv.win); }
  }
  if (win.appId === 'widgets' && system.isRoot) {
    const wv = ui.windowViews.get(win.id); if (!wv) return;
    const clock = wv.content.querySelector('.widget-clock'); if (clock) clock.textContent = new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
    const sw = wv.content.querySelector('.stopwatch-display'); if (sw) sw.textContent = fmtTime(ui.stopwatch.elapsed, 1);
    const timer = wv.content.querySelector('.timer-display'); if (timer) timer.textContent = fmtTime(ui.timer?.remaining ?? 0, 0);
  }
  if (win.appId === 'tasks') {
    const wv = ui.windowViews.get(win.id); if (!wv || wv.content.contains(document.activeElement)) return;
    if (!win.data.lastTaskRefresh || Date.now() - win.data.lastTaskRefresh > 1600) { win.data.lastTaskRefresh = Date.now(); ui.refreshWindow(system, win); }
  }
}
