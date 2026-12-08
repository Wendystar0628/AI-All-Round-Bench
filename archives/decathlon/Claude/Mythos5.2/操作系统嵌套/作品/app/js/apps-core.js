/* 根系统常用应用：文件管理器、文本与程序编辑器、设置、操作说明；拖放管理；巡检信息。*/
(function (G) {
'use strict';
const { h, ico, btn, fmtSize, fmtDate, extOf, baseOf, dirOf, joinP } = G.NOSDom; const NS = G.NS;
G.NOSApps = G.NOSApps || { classes: {} };
const FILE_ICON = { '.ns': 'code', '.scene': 'scene', '.sheet': 'sheet', '.flt': 'helicopter', '.snap': 'snap', '.md': 'doc', '.txt': 'doc', '.json': 'code' };
const TYPE_NAME = { '.ns': 'NS 程序', '.scene': '三维场景', '.sheet': '工作簿', '.flt': '飞行记录', '.snap': '快照', '.nsc': '编译缓存', '.md': '文档', '.txt': '文本', '.json': '数据' };

// ---------------------------------------------------------------- 拖放（文件在各层文件管理器之间双向传递）
class DnD {
  constructor(desk) { this.desk = desk; this.active = null; }
  begin(src, e) {
    if (this.active) return; const desk = this.desk; this.active = src; this.ghost = h('div', { class: 'dragghost', text: '📄 ' + src.label }); this.mark = h('div', { class: 'dropmark', style: 'display:none' }); this.tip = h('div', { class: 'dragghost', style: 'display:none;background:var(--acc)' });
    desk.el.append(this.ghost, this.mark, this.tip); this.moveTo(e.clientX, e.clientY);
    this.mv = (ev) => { ev.preventDefault(); this.moveTo(ev.clientX, ev.clientY); }; this.up = (ev) => { this.finish(ev.clientX, ev.clientY); }; this.key = (ev) => { if (ev.key === 'Escape') this.cancel(); };
    window.addEventListener('pointermove', this.mv, true); window.addEventListener('pointerup', this.up, true); window.addEventListener('keydown', this.key, true);
  }
  target(x, y) { this.ghost.style.display = 'none'; const el = document.elementFromPoint(x, y); this.ghost.style.display = ''; const t = el && el.closest ? el.closest('[data-drop-path]') : null; return t; }
  moveTo(x, y) {
    const sc = this.desk.scale; this.ghost.style.left = (x / sc + 14) + 'px'; this.ghost.style.top = (y / sc + 10) + 'px'; const t = this.target(x, y);
    if (t) { const r = t.getBoundingClientRect(); const dr = this.desk.el.getBoundingClientRect(); this.mark.style.display = 'block'; this.mark.style.left = (r.left - dr.left) / sc + 'px'; this.mark.style.top = (r.top - dr.top) / sc + 'px'; this.mark.style.width = r.width / sc + 'px'; this.mark.style.height = r.height / sc + 'px';
      const sys = t.getAttribute('data-system-id') || 'outer'; const path = t.getAttribute('data-drop-path'); this.tip.style.display = 'block'; this.tip.textContent = '投放到  ' + sys + ' : ' + path; this.tip.style.left = (x / sc + 14) + 'px'; this.tip.style.top = (y / sc + 40) + 'px'; }
    else { this.mark.style.display = 'none'; this.tip.style.display = 'none'; }
  }
  cleanup() { window.removeEventListener('pointermove', this.mv, true); window.removeEventListener('pointerup', this.up, true); window.removeEventListener('keydown', this.key, true); this.ghost.remove(); this.mark.remove(); this.tip.remove(); const a = this.active; this.active = null; return a; }
  cancel() { const a = this.cleanup(); if (a && a.onEnd) a.onEnd(false); }
  finish(x, y) {
    const t = this.target(x, y); const a = this.cleanup(); let ok = false;
    if (t && a) { const sys = t.getAttribute('data-system-id') || 'outer'; const path = t.getAttribute('data-drop-path'); const files = a.getFiles(); ok = this.deliver(a, sys, path, t, files); }
    if (a && a.onEnd) a.onEnd(ok);
  }
  deliver(a, sys, path, el, files) {
    const desk = this.desk, root = desk.root;
    if (!files.length) { desk.notify('文件传递', '没有可传递的文件', 'err'); return false; }
    if (sys === 'outer') { if (el._onDrop) { el._onDrop(path, files, a.srcSys); return true; } desk.notify('文件传递', '目标不接受投放', 'err'); return false; }
    const pid = parseInt(el.getAttribute('data-drop-pid'), 10); const okq = root.sendTo(sys, pid, { t: 'drop', dir: path, files, src: a.srcSys }); desk.notify('文件传递', '已把 ' + files.length + ' 个文件交给 ' + sys + ':' + path + '（目标取得独立副本）', okq ? 'ok' : 'err'); return okq;
  }
}
// 来自子系统文件管理器的拖放请求
NS.hooks.filedrag = (root, a) => { // a = [sysid, pid, {paths,label,src}]
  const ctx = G.NOS; const p = a[2]; const sysid = a[0], pid = a[1]; const dev = NS.devs.get(sysid); if (!dev) return NS.mapOf({ err: 'ENODEV' });
  const getFiles = () => { const out = []; for (const path of p.paths) { const st = dev.disk.stat(path); if (!st) continue; const base = path.split('/').pop(); if (st.t === 'f') out.push({ rel: base, data: dev.disk.get(path), isdir: false }); else { out.push({ rel: base, data: '', isdir: true }); for (const [k, f] of dev.disk.files) if (k.startsWith(path + '/')) out.push({ rel: base + k.substring(path.length), data: f.t === 'f' ? f.d : '', isdir: f.t === 'd' }); } } return out; };
  const e = ctx.lastPointer || { clientX: 0, clientY: 0 };
  ctx.desk.dnd.begin({ srcSys: sysid, label: p.label, getFiles, onEnd: (ok) => { root.sendTo(sysid, pid, { t: 'ev', ev: { k: 'dragend', dropped: ok } }); } }, e); return true;
};
document.addEventListener('pointermove', (e) => { if (G.NOS) G.NOS.lastPointer = { clientX: e.clientX, clientY: e.clientY }; }, true);
document.addEventListener('pointerdown', (e) => { if (G.NOS) G.NOS.lastPointer = { clientX: e.clientX, clientY: e.clientY }; }, true);

// ---------------------------------------------------------------- 文件管理器
class FilesApp {
  constructor(desk, win, opts) { this.desk = desk; this.win = win; this.root = desk.root; this.fs = desk.root.disk; this.cwd = opts.path && this.fs.stat(opts.path) && this.fs.stat(opts.path).t === 'd' ? opts.path : '/Documents'; this.hist = []; this.hpos = -1; this.sel = new Set(); this.anchor = null; this.clip = null; this.msg = ''; this.last = null; }
  mount(body) {
    body.classList.add('col'); this.path = h('input', { class: 'in mono', style: 'flex:1', tid: 'files-path', aria: '路径', onkeydown: (e) => { if (e.key === 'Enter') this.go(this.path.value.trim()); e.stopPropagation(); } });
    const I = (tid, lb, icon, fn) => btn('', fn, { tid, aria: lb, icon, title: lb, cls: 'icon' });
    const tb = h('div', { class: 'toolbar' }, I('files-back', '后退', 'back', () => this.back()), I('files-forward', '前进', 'fwd', () => this.fwd()), I('files-up', '上一级', 'up', () => this.go(dirOf(this.cwd))), this.path,
      I('files-new-file', '新建文件', 'newfile', () => this.newItem('f')), I('files-new-folder', '新建文件夹', 'newfolder', () => this.newItem('d')), I('files-open', '打开', 'play', () => this.openSel()), I('files-copy', '复制', 'copy', () => this.copy(false)), I('files-cut', '剪切', 'cut' in G.NOSDisplay.ICONS ? 'cut' : 'copy', () => this.copy(true)), I('files-paste', '粘贴', 'paste', () => this.paste()),
      I('files-rename', '重命名', 'rename', () => this.rename()), I('files-delete', '删除', 'trash', () => this.del()), I('files-import', '从本机导入', 'upload', () => this.importLocal()), I('files-export', '导出到本机', 'download', () => this.exportLocal()));
    const NAV = [['/', '根目录', 'home'], ['/Documents', '文档', 'doc'], ['/Downloads', '下载', 'download'], ['/Trash', '回收站', 'trash'], ['/Demo', '示例资源', 'scene'], ['/Programs', '程序', 'code'], ['/Snapshots', '快照', 'snap'], ['/Flights', '飞行记录', 'helicopter'], ['/System', '系统', 'cpu']];
    this.nav = h('div', { style: 'width:150px;flex:none;background:#eef1f8;border-right:1px solid var(--line);padding:6px;overflow:auto' }, NAV.map(([p, l, i]) => h('div', { class: 'ci', tid: 'files-nav', 'd-file-path': p, aria: l, style: 'display:flex;gap:8px;align-items:center;height:30px;padding:0 8px;border-radius:6px;cursor:pointer', onclick: () => this.go(p) }, ico(i, 15), l)));
    this.list = h('div', { class: 'grow scroll', style: 'background:#fff', tid: 'files-list', aria: '文件列表', 'd-system-id': 'outer', 'd-drop-path': this.cwd }); this.list._onDrop = (p, files, src) => this.receive(this.cwd, files, src);
    this.status = h('div', { class: 'statusbar' }); this.main = h('div', { class: 'row grow', style: 'align-items:stretch;min-height:0' }, this.nav, this.list);
    body.append(tb, this.main, this.status); this.list.addEventListener('pointerdown', (e) => { if (e.target === this.list) { this.sel.clear(); this.paint(); } }); this.list.addEventListener('contextmenu', (e) => { if (e.target === this.list) { e.preventDefault(); this.menu(e, null); } });
    this.go(this.cwd, true); this.fsl = () => { if (this.win.el.isConnected) this.refresh(); }; this.root.on('fs', this.fsl);
  }
  destroy() { const l = this.root.listeners['fs']; if (l) { const i = l.indexOf(this.fsl); if (i >= 0) l.splice(i, 1); } }
  go(p, first) { p = G.NOSDisk.norm(p || '/'); const st = this.fs.stat(p); if (!st || st.t !== 'd') { this.setMsg('路径不存在：' + p, 'err'); return; } this.cwd = p; this.sel.clear(); this.anchor = null; if (!first || this.hpos < 0) { this.hist = this.hist.slice(0, this.hpos + 1); this.hist.push(p); this.hpos = this.hist.length - 1; } this.list.setAttribute('data-drop-path', p); this.refresh(); this.win.setTitle('文件管理器 · ' + p); }
  back() { if (this.hpos > 0) { this.hpos--; this.go(this.hist[this.hpos], true); this.hpos = Math.min(this.hpos, this.hist.length - 1); } } fwd() { if (this.hpos < this.hist.length - 1) { this.hpos++; this.go(this.hist[this.hpos], true); } }
  setMsg(t, k) { this.msg = t; this.status.textContent = ''; this.status.append(h('span', { text: this.items ? this.items.length + ' 项' + (this.sel.size ? '，已选 ' + this.sel.size + ' 项' : '') : '' }), h('span', { style: k === 'err' ? 'color:#d93636' : k === 'ok' ? 'color:#15803d' : '', text: t })); }
  refresh() {
    this.path.value = this.cwd; let items = this.fs.list(this.cwd).filter((e) => !(this.cwd === '/Trash' && e.n.startsWith('.')) && !e.n.endsWith('.nsc'));
    items.sort((a, b) => (a.t === b.t ? a.n.localeCompare(b.n, 'zh') : a.t === 'd' ? -1 : 1)); this.items = items; this.list.textContent = '';
    const tbl = h('table', { class: 'tbl' }, h('thead', null, h('tr', null, ['名称', '类型', '大小', '修改时间'].map((x) => h('th', { text: x })))), this.tbody = h('tbody'));
    for (const e of items) { const p = joinP(this.cwd, e.n); const tr = h('tr', { tid: 'files-item', 'd-file-path': p, 'd-file-type': e.t, 'd-system-id': 'outer', 'd-drop-path': e.t === 'd' ? p : this.cwd, aria: e.n }, h('td', { style: 'display:flex;gap:8px;align-items:center' }, ico(e.t === 'd' ? 'folder' : (FILE_ICON[extOf(e.n)] || 'file'), 16, e.t === 'd' ? '#d9992b' : 'var(--acc-d)'), e.n), h('td', { text: e.t === 'd' ? '文件夹' : (TYPE_NAME[extOf(e.n)] || '文件') }), h('td', { text: e.t === 'd' ? '' : fmtSize(e.s) }), h('td', { text: fmtDate(e.m) })); tr._p = p; tr._e = e; if (e.t === 'd') tr._onDrop = (dp, files, src) => this.receive(p, files, src); this.hookRow(tr, e, p); this.tbody.appendChild(tr); }
    this.list.appendChild(tbl); this.paint(); this.setMsg(this.msg === '' ? '' : this.msg);
  }
  hookRow(tr, e, p) {
    tr.addEventListener('pointerdown', (ev) => { if (ev.button === 2) { if (!this.sel.has(p)) { this.sel.clear(); this.sel.add(p); this.paint(); } return; } if (ev.shiftKey && this.anchor) { const ps = this.items.map((x) => joinP(this.cwd, x.n)); const a = ps.indexOf(this.anchor), b = ps.indexOf(p); this.sel.clear(); for (let i = Math.min(a, b); i <= Math.max(a, b); i++) this.sel.add(ps[i]); } else if (ev.ctrlKey) { if (this.sel.has(p)) this.sel.delete(p); else this.sel.add(p); this.anchor = p; } else { if (!this.sel.has(p)) { this.sel.clear(); this.sel.add(p); } this.anchor = p; } this.paint();
      const sx = ev.clientX, sy = ev.clientY; let started = false; const mv = (m) => { if (!started && Math.abs(m.clientX - sx) + Math.abs(m.clientY - sy) > 6) { started = true; window.removeEventListener('pointermove', mv, true); window.removeEventListener('pointerup', up, true); this.startDrag(m); } }; const up = () => { window.removeEventListener('pointermove', mv, true); window.removeEventListener('pointerup', up, true); }; window.addEventListener('pointermove', mv, true); window.addEventListener('pointerup', up, true); });
    tr.addEventListener('dblclick', () => this.openPath(p, e)); tr.addEventListener('contextmenu', (ev) => { ev.preventDefault(); this.menu(ev, p); });
  }
  startDrag(e) { const paths = Array.from(this.sel); if (!paths.length) return; const fs = this.fs; const getFiles = () => { const out = []; for (const path of paths) { const st = fs.stat(path); if (!st) continue; const base = baseOf(path); if (st.t === 'f') out.push({ rel: base, data: fs.get(path), isdir: false }); else { out.push({ rel: base, data: '', isdir: true }); for (const [k, f] of fs.files) if (k.startsWith(path + '/')) out.push({ rel: base + k.substring(path.length), data: f.t === 'f' ? f.d : '', isdir: f.t === 'd' }); } } return out; }; this.desk.dnd.begin({ srcSys: 'outer', label: paths.length === 1 ? baseOf(paths[0]) : paths.length + ' 个项目', getFiles }, e); }
  paint() { for (const tr of this.tbody ? this.tbody.children : []) { tr.classList.toggle('sel', this.sel.has(tr._p)); tr.setAttribute('data-selected', this.sel.has(tr._p) ? '1' : '0'); } }
  menu(ev, p) { const it = []; if (p) it.push({ label: '打开', fn: () => this.openSel() }, { label: '复制', fn: () => this.copy(false) }, { label: '剪切', fn: () => this.copy(true) }, { label: '重命名', fn: () => this.rename() }, { label: this.cwd === '/Trash' ? '还原' : '删除', fn: () => (this.cwd === '/Trash' ? this.restore() : this.del()) }, { label: '导出到本机', fn: () => this.exportLocal() }); else it.push({ label: '新建文件', fn: () => this.newItem('f') }, { label: '新建文件夹', fn: () => this.newItem('d') }, { label: '粘贴', fn: () => this.paste() }, ...(this.cwd === '/Trash' ? [{ label: '清空回收站', fn: () => this.emptyTrash() }] : [])); this.desk.showCtx(ev.clientX / this.desk.scale, ev.clientY / this.desk.scale, it); }
  openSel() { const p = Array.from(this.sel)[0]; if (!p) { this.setMsg('请先选择要打开的项目', 'err'); return; } const e = this.items.find((x) => joinP(this.cwd, x.n) === p); this.openPath(p, e); }
  openPath(p, e) { if (e.t === 'd') { this.go(p); return; } const x = extOf(p); if (x === '.sheet') this.desk.open('spreadsheet', { path: p }); else this.desk.open('editor', { path: p, reuse: p }); }
  ask(title, def, cb) { const inp = h('input', { class: 'in', style: 'width:100%', value: def, tid: 'files-dialog-input', aria: title }); const dlg = h('div', { class: 'ctxmenu', style: 'position:absolute;left:50%;top:28%;transform:translateX(-50%);width:360px;padding:16px;z-index:50', tid: 'files-dialog', aria: title }, h('b', { text: title }), h('div', { style: 'margin:10px 0' }, inp), h('div', { class: 'row gap', style: 'justify-content:flex-end' }, btn('确定', () => { dlg.remove(); cb(inp.value.trim()); }, { cls: 'p', tid: 'files-dialog-ok' }), btn('取消', () => dlg.remove(), { tid: 'files-dialog-cancel' }))); this.win.body.appendChild(dlg); inp.focus(); inp.select(); inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { dlg.remove(); cb(inp.value.trim()); } else if (e.key === 'Escape') dlg.remove(); }); }
  newItem(kind) { this.ask(kind === 'd' ? '新建文件夹' : '新建文件', kind === 'd' ? '新建文件夹' : '新建文件.txt', (n) => { if (!n || n.includes('/')) { this.setMsg('名称无效', 'err'); return; } const p = joinP(this.cwd, n); if (this.fs.stat(p)) { this.setMsg('已存在同名项目', 'err'); return; } if (kind === 'd') this.fs.mkdir(p, Date.now()); else this.fs.put(p, '', Date.now()); this.changed(); this.sel = new Set([p]); this.refresh(); this.setMsg('已创建 ' + n, 'ok'); }); }
  rename() { const p = Array.from(this.sel); if (p.length !== 1) { this.setMsg('请只选择一个项目再重命名', 'err'); return; } this.ask('重命名', baseOf(p[0]), (n) => { if (!n || n.includes('/')) { this.setMsg('名称无效', 'err'); return; } const np = joinP(dirOf(p[0]), n); if (np === p[0]) return; if (this.fs.stat(np)) { this.setMsg('已存在同名项目', 'err'); return; } this.fs.rename(p[0], np, Date.now()); this.changed(); this.sel = new Set([np]); this.refresh(); this.setMsg('已重命名为 ' + n, 'ok'); }); }
  copy(cut) { const p = Array.from(this.sel); if (!p.length) { this.setMsg('请先选择项目', 'err'); return; } this.clip = { paths: p, cut }; this.setMsg((cut ? '已剪切 ' : '已复制 ') + p.length + ' 项', 'ok'); G.NOSClip = G.NOSClip || []; G.NOSClip.unshift({ text: p.map(baseOf).join('、'), src: '文件管理器', t: Date.now() }); this.root.emit('clip'); }
  freeName(dir, n) { if (!this.fs.stat(joinP(dir, n))) return n; const x = extOf(n); const b = x ? n.slice(0, -x.length) : n; let k = 2; while (this.fs.stat(joinP(dir, b + ' (' + k + ')' + x))) k++; return b + ' (' + k + ')' + x; }
  paste() { if (!this.clip) { this.setMsg('剪贴板是空的', 'err'); return; } for (const p of this.clip.paths) { const nm = this.freeName(this.cwd, baseOf(p)); if (this.clip.cut) this.fs.rename(p, joinP(this.cwd, nm), Date.now()); else this.fs.copy(p, joinP(this.cwd, nm), Date.now()); } if (this.clip.cut) this.clip = null; this.changed(); this.refresh(); this.setMsg('已粘贴', 'ok'); }
  del() { const ps = Array.from(this.sel); if (!ps.length) { this.setMsg('请先选择要删除的项目', 'err'); return; } if (this.cwd === '/Trash') { if (!confirm('将永久删除 ' + ps.length + ' 项，无法恢复。继续吗？')) return; ps.forEach((p) => this.fs.del(p)); this.trashIndex(null); this.changed(); this.sel.clear(); this.refresh(); this.setMsg('已永久删除', 'ok'); return; }
    const idx = this.trashIndex(); for (const p of ps) { const nm = this.freeName('/Trash', baseOf(p)); this.fs.rename(p, joinP('/Trash', nm), Date.now()); idx[nm] = p; } this.trashIndex(idx); this.changed(); this.sel.clear(); this.refresh(); this.setMsg('已移入回收站（可在「回收站」中还原）', 'ok'); this.desk.notify('文件操作', '已把 ' + ps.length + ' 项移入回收站', 'info'); }
  trashIndex(set) { const p = '/Trash/.index.json'; if (set === undefined) { try { return JSON.parse(this.fs.get(p) || '{}'); } catch (e) { return {}; } } if (set === null) { const idx = this.trashIndex(); for (const k of Object.keys(idx)) if (!this.fs.stat(joinP('/Trash', k))) delete idx[k]; this.fs.put(p, JSON.stringify(idx), Date.now()); return; } this.fs.put(p, JSON.stringify(set), Date.now()); }
  restore() { const idx = this.trashIndex(); let n = 0; for (const p of this.sel) { const nm = baseOf(p); const dst = idx[nm] || joinP('/Documents', nm); const d2 = this.fs.stat(dst) ? joinP(dirOf(dst), this.freeName(dirOf(dst), baseOf(dst))) : dst; this.fs.rename(p, d2, Date.now()); delete idx[nm]; n++; } this.trashIndex(idx); this.changed(); this.sel.clear(); this.refresh(); this.setMsg('已还原 ' + n + ' 项', 'ok'); this.desk.notify('文件操作', '已还原 ' + n + ' 项', 'ok'); }
  emptyTrash() { if (!confirm('清空回收站将永久删除其中全部内容，继续吗？')) return; for (const e of this.fs.list('/Trash')) this.fs.del(joinP('/Trash', e.n)); this.changed(); this.refresh(); this.setMsg('回收站已清空', 'ok'); }
  async importLocal() { const r = await G.nosHost.openFile(); if (!r.ok) { if (!r.canceled) this.setMsg('导入失败', 'err'); return; } const n = this.freeName(this.cwd, r.name); this.fs.put(joinP(this.cwd, n), r.data, Date.now()); this.changed(); this.refresh(); this.setMsg('已从本机导入 ' + n, 'ok'); }
  async exportLocal() { const p = Array.from(this.sel); if (p.length !== 1 || this.fs.stat(p[0]).t !== 'f') { this.setMsg('请只选择一个文件再导出', 'err'); return; } const r = await G.nosHost.saveAs(baseOf(p[0]), this.fs.get(p[0])); if (r.ok) this.setMsg('已保存到本机：' + r.path, 'ok'); }
  changed() { this.root.fsChanged && this.root.fsChanged(); this.root.emit('fs'); }
  // 接收投放：取得独立副本；重名可取消或确认覆盖；存储配额不足时失败并反馈
  receive(dir, files, src) {
    const exist = files.filter((f) => this.fs.stat(joinP(dir, f.rel))); const go = () => { let n = 0; for (const f of files) { const p = joinP(dir, f.rel); if (f.isdir) { this.fs.mkdir(p, Date.now()); continue; } const old = this.fs.get(p); const delta = f.data.length - (old ? old.length : -p.length); if (delta > 0 && this.root.disk.quota && this.root.disk.used + delta > this.root.disk.quota) { this.desk.notify('文件传递失败', '目标存储配额不足', 'err'); return; } this.fs.put(p, f.data, Date.now()); n++; } this.changed(); if (this.cwd) this.refresh(); this.desk.notify('已收到文件', '来自 ' + src + '：' + n + ' 个文件 → ' + dir, 'ok'); };
    if (exist.length) { if (confirm('目标 ' + dir + ' 中已有 ' + exist.length + ' 个同名项目（' + exist[0].rel + '），覆盖吗？')) go(); else this.desk.notify('文件传递', '已取消，未覆盖任何文件', 'info'); } else go();
  }
}

// ---------------------------------------------------------------- 文本与程序编辑器（与子系统编辑器同一套功能）
class EditorApp {
  constructor(desk, win, opts) { this.desk = desk; this.win = win; this.root = desk.root; this.path = ''; this.saved = ''; this.runPid = 0; this.outShown = 0; this.initPath = opts.path; }
  mount(body) {
    body.classList.add('col'); this.fname = h('input', { class: 'in mono', style: 'flex:1', tid: 'editor-filename', aria: '文件名', placeholder: '文件路径，如 /Documents/笔记.txt', onkeydown: (e) => { e.stopPropagation(); if (e.key === 'Enter') this.guard(() => this.load(this.fname.value.trim())); } });
    this.text = h('textarea', { class: 'in mono grow', style: 'width:100%;height:auto;flex:1;border-radius:0;border:0;resize:none;padding:8px;line-height:1.5;white-space:pre;tab-size:2;user-select:text', tid: 'editor-text', aria: '编辑区', spellcheck: false, oninput: () => this.upd(), onkeydown: (e) => { e.stopPropagation(); if (e.key === 'Tab') { e.preventDefault(); const s = this.text.selectionStart; this.text.setRangeText('  ', s, this.text.selectionEnd, 'end'); this.upd(); } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); this.save(); } }, onclick: () => this.upd(), onkeyup: () => this.upd() });
    this.out = h('div', { class: 'mono', style: 'height:110px;flex:none;background:#10162a;color:#d6e0ff;overflow:auto;padding:6px 10px;font-size:12px;white-space:pre-wrap;user-select:text', tid: 'editor-output', aria: '输出' }); this.stat = h('div', { class: 'statusbar' });
    const tb = h('div', { class: 'toolbar' }, btn('新建', () => this.guard(() => this.newDoc()), { tid: 'editor-new' }), btn('打开', () => this.guard(() => this.load(this.fname.value.trim())), { tid: 'editor-open' }), btn('保存', () => this.save(), { tid: 'editor-save', cls: 'p' }), this.fname, btn('▶ 运行', () => this.run(), { tid: 'editor-run', cls: 'p' }), btn('编译', () => this.compile(), { tid: 'editor-compile' }));
    body.append(tb, this.text, this.out, this.stat); if (this.initPath) this.load(this.initPath); else this.upd(); this.timer = setInterval(() => this.poll(), 250);
  }
  destroy() { clearInterval(this.timer); }
  dirty() { return this.text.value !== this.saved; }
  upd() { const t = this.text.value; const pre = t.substring(0, this.text.selectionStart); const ln = pre.split('\n'); this.stat.textContent = ''; this.stat.append(h('span', { text: '第 ' + ln.length + ' 行，第 ' + (ln[ln.length - 1].length + 1) + ' 列 · ' + t.length + ' 字符' }), h('span', { style: this.dirty() ? 'color:#d97706' : '', text: this.dirty() ? '● 未保存' : '已保存' }), h('span', { text: this.msg || '' })); this.win.setTitle('编辑器 · ' + (this.path ? baseOf(this.path) : '未命名') + (this.dirty() ? ' ●' : '')); }
  say(t) { this.msg = t; this.upd(); }
  load(p) { if (!p) { this.say('请填写路径'); return; } const d = this.root.disk.get(p); if (d == null) { this.say('无法打开：' + p + ' 不存在'); return; } this.path = p; this.fname.value = p; this.text.value = d; this.saved = d; this.say('已打开 ' + p); }
  newDoc() { this.path = ''; this.fname.value = ''; this.text.value = ''; this.saved = ''; this.out.textContent = ''; this.say('新建空白文档'); }
  save() { let p = this.fname.value.trim(); if (!p) { this.say('请先在文件名栏填写路径'); return false; } if (!p.startsWith('/')) p = '/Documents/' + p; const q = this.root.disk.quota; this.root.disk.put(p, this.text.value, Date.now()); this.path = p; this.fname.value = p; this.saved = this.text.value; this.root.fsChanged && this.root.fsChanged(); this.root.emit('fs'); this.say('已保存 ' + p); this.desk.notify('文件已保存', p, 'ok', true); return true; }
  guard(next) { if (!this.dirty()) { next(); return; } const dlg = h('div', { class: 'ctxmenu', style: 'position:absolute;left:50%;top:28%;transform:translateX(-50%);width:380px;padding:16px;z-index:50', tid: 'editor-dialog', aria: '有未保存的修改' }, h('b', { text: '有未保存的修改' }), h('div', { style: 'margin:10px 0', text: '是否保存对 ' + (this.path || '未命名文档') + ' 的修改？' }), h('div', { class: 'row gap', style: 'justify-content:flex-end' }, btn('保存', () => { dlg.remove(); if (this.save()) next(); }, { cls: 'p', tid: 'editor-dlg-save' }), btn('放弃修改', () => { dlg.remove(); this.saved = this.text.value; next(); }, { cls: 'd', tid: 'editor-dlg-discard' }), btn('取消', () => dlg.remove(), { tid: 'editor-dlg-cancel' }))); this.win.body.appendChild(dlg); }
  canClose() { return new Promise((res) => { if (!this.dirty()) { res(true); return; } const dlg = h('div', { class: 'ctxmenu', style: 'position:absolute;left:50%;top:28%;transform:translateX(-50%);width:380px;padding:16px;z-index:50', tid: 'editor-dialog', aria: '有未保存的修改' }, h('b', { text: '有未保存的修改' }), h('div', { style: 'margin:10px 0', text: '关闭前是否保存对 ' + (this.path || '未命名文档') + ' 的修改？' }), h('div', { class: 'row gap', style: 'justify-content:flex-end' }, btn('保存', () => { dlg.remove(); res(this.save()); }, { cls: 'p', tid: 'editor-dlg-save' }), btn('放弃修改', () => { dlg.remove(); res(true); }, { cls: 'd', tid: 'editor-dlg-discard' }), btn('取消', () => { dlg.remove(); res(false); }, { tid: 'editor-dlg-cancel' }))); this.win.body.appendChild(dlg); }); }
  compile() { const p = this.fname.value.trim(); if (!p.endsWith('.ns')) { this.say('只有 .ns 程序可以编译'); return; } if (this.dirty() && !this.save()) return; const r = this.root.codeFor(p, true); if (r.err) { this.out.textContent += '✗ 编译失败：' + r.err + '\n'; this.say('编译失败'); } else { this.out.textContent += '✓ 编译成功（已写入 ' + p + 'c；用时 ' + (r.used || 0) + ' 条指令，计入根系统预算）\n'; this.say('编译成功'); } this.out.scrollTop = 1e9; }
  run() { const p = this.fname.value.trim(); if (!p.endsWith('.ns')) { this.say('只有 .ns 程序可以运行'); return; } if (this.dirty() && !this.save()) return; this.out.textContent = ''; const r = this.root.runProgram(p, {}, { name: baseOf(p) }); if (r.err) { this.out.textContent = '✗ 无法运行：' + r.err + '\n'; this.say('运行失败'); return; } this.runPid = r.pid; this.outShown = 0; this.out.textContent = '▶ 已启动 ' + baseOf(p) + '（进程 ' + r.pid + '）\n'; this.say('正在运行'); }
  poll() { if (!this.runPid) return; const p = this.root.procs.get(this.runPid) || this.root.dead.find((x) => x.pid === this.runPid); if (!p) return; while (this.outShown < p.out.length) this.out.textContent += p.out[this.outShown++] + '\n'; if (p.state === 'done' || p.state === 'err') { this.out.textContent += p.state === 'err' ? '✗ 异常结束：' + p.err + '\n' : '■ 已结束，返回值 ' + JSON.stringify(p.exitcode) + '\n'; this.runPid = 0; this.say(p.state === 'err' ? '异常结束' : '已结束'); } this.out.scrollTop = 1e9; }
  focus() { setTimeout(() => this.text && this.text.focus(), 0); }
}

// ---------------------------------------------------------------- 设置
class SettingsApp {
  constructor(desk, win) { this.desk = desk; this.win = win; }
  mount(body) { body.classList.add('scroll'); this.body = body; this.render(); this.sl = () => this.render(); }
  render() {
    const d = this.desk, s = d.settings; const b = this.body; b.textContent = '';
    const WP = [['dawn', '黎明湖'], ['alpine', '高山晴空'], ['dusk', '暮紫'], ['forest', '森林晨光'], ['night', '星夜']];
    const sec = (t, ...c) => h('div', { class: 'card', style: 'margin:8px 12px;padding:8px 12px' }, h('div', { style: 'font-weight:700;margin-bottom:6px', text: t }), ...c);
    const wp = h('div', { class: 'row gap', style: 'flex-wrap:nowrap', tid: 'settings-wallpaper-group', aria: '壁纸' }); for (const [k, l] of WP) { const cv = document.createElement('canvas'); cv.width = 104; cv.height = 58; cv.getContext('2d').drawImage(G.NOSDisplay.wallCanvas(104, 58, 'root:' + k, 'outer'), 0, 0); cv.style.cssText = 'border-radius:6px;display:block'; wp.appendChild(h('button', { class: 'btn' + (s.wallpaper === k ? ' on' : ''), style: 'height:auto;padding:5px;flex-direction:column;gap:3px', tid: 'settings-wallpaper', 'd-value': k, aria: '壁纸 ' + l, onclick: () => { s.wallpaper = k; d.applySettings(); this.render(); } }, cv, h('span', { style: 'font-size:12px', text: l }))); }
    const ac = h('div', { class: 'row gap', tid: 'settings-accent-group', aria: '强调色' }); for (const k in G.NOSDesktop.ACCENTS) ac.appendChild(h('button', { class: 'btn icon' + (s.accent === k ? ' on' : ''), style: `width:34px;height:34px;background:${G.NOSDesktop.ACCENTS[k]};border-color:${s.accent === k ? '#111' : G.NOSDesktop.ACCENTS[k]}`, tid: 'settings-accent', 'd-value': k, aria: '强调色 ' + k, onclick: () => { s.accent = k; d.applySettings(); this.render(); } }, s.accent === k ? ico('check', 16, '#fff') : null));
    const sc = h('div', { class: 'row gap', tid: 'settings-scale-group', aria: '界面缩放' }); for (const v of [90, 100, 110, 125, 150, 175]) sc.appendChild(h('button', { class: 'btn' + (s.scale === v ? ' on' : ''), tid: 'settings-scale', 'd-value': v, aria: '缩放 ' + v + '%', onclick: () => { s.scale = v; d.applySettings(); this.render(); } }, v + '%'));
    const nm = h('input', { class: 'in', value: s.name, style: 'width:220px', tid: 'settings-name', aria: '系统名称', onkeydown: (e) => e.stopPropagation(), onchange: (e) => { s.name = e.target.value || '我的根系统'; d.applySettings(); d.startEl.querySelector('#start-head').textContent = s.name + '  ·  第 0 层'; } });
    const dnd = h('button', { class: 'btn' + (s.dnd ? ' on' : ''), tid: 'settings-dnd', aria: '免打扰', onclick: () => { s.dnd = !s.dnd; d.applySettings(); this.render(); } }, ico('bell', 14), s.dnd ? '免打扰：开' : '免打扰：关');
    b.append(sec('壁纸', wp), sec('强调色', ac), sec('界面缩放（缩放后窗口操作与对子系统桌面的输入命中保持正确）', sc), sec('系统名称与通知', h('div', { class: 'row gap' }, nm, dnd)));
  }
}

// ---------------------------------------------------------------- 操作说明（读取随项目交付的 /Docs/操作说明.md）
class HelpApp {
  constructor(desk, win) { this.desk = desk; this.win = win; this.root = desk.root; }
  mount(body) {
    body.classList.add('row'); body.style.alignItems = 'stretch'; this.toc = h('div', { style: 'width:190px;flex:none;background:#eef1f8;border-right:1px solid var(--line);overflow:auto;padding:8px', tid: 'help-toc', aria: '目录' }); this.page = h('div', { class: 'grow scroll', style: 'padding:18px 26px;line-height:1.75;background:#fff;user-select:text', tid: 'help-content', aria: '操作说明正文' }); body.append(this.toc, this.page);
    const md = this.root.disk.get('/Docs/操作说明.md') || '# 操作说明\n\n（文档缺失）'; this.render(md);
  }
  render(md) {
    const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); const inl = (s) => esc(s).replace(/`([^`]+)`/g, '<code style="background:#eef1f8;padding:1px 5px;border-radius:4px;font-family:var(--mono)">$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
    const lines = md.split('\n'); let html = ''; let inCode = false, inList = false, tbl = null; const heads = []; const flush = () => { if (inList) { html += '</ul>'; inList = false; } if (tbl) { html += '<table class="tbl" style="margin:8px 0">' + tbl.map((r, i) => '<tr>' + r.map((c) => (i === 0 ? '<th>' : '<td style="white-space:normal">') + inl(c) + (i === 0 ? '</th>' : '</td>')).join('') + '</tr>').join('') + '</table>'; tbl = null; } };
    for (const ln of lines) {
      if (ln.startsWith('```')) { flush(); inCode = !inCode; html += inCode ? '<pre style="background:#10162a;color:#dfe7ff;padding:10px 14px;border-radius:8px;overflow:auto;font-family:var(--mono);font-size:12px;line-height:1.5">' : '</pre>'; continue; }
      if (inCode) { html += esc(ln) + '\n'; continue; }
      const m = /^(#{1,3})\s+(.*)$/.exec(ln); if (m) { flush(); const id = 'h' + heads.length; heads.push({ id, lv: m[1].length, t: m[2] }); html += `<h${m[1].length + 0} id="${id}" style="margin:${m[1].length === 1 ? 4 : 18}px 0 6px;color:var(--acc-d)">${inl(m[2])}</h${m[1].length}>`; continue; }
      if (/^\s*[-*]\s+/.test(ln)) { if (tbl) flush(); if (!inList) { html += '<ul style="margin:4px 0;padding-left:22px">'; inList = true; } html += '<li>' + inl(ln.replace(/^\s*[-*]\s+/, '')) + '</li>'; continue; }
      if (/^\|.*\|$/.test(ln.trim())) { if (inList) flush(); const cells = ln.trim().slice(1, -1).split('|').map((x) => x.trim()); if (cells.every((c) => /^:?-{2,}:?$/.test(c))) continue; if (!tbl) tbl = []; tbl.push(cells); continue; }
      flush(); if (ln.trim() === '') { html += ''; continue; } html += '<p style="margin:6px 0">' + inl(ln) + '</p>';
    }
    flush(); this.page.innerHTML = html; this.toc.textContent = ''; for (const hh of heads) this.toc.appendChild(h('div', { class: 'ci', style: `padding:4px ${6 + (hh.lv - 1) * 12}px;cursor:pointer;border-radius:6px;font-size:${hh.lv === 1 ? 13 : 12}px;font-weight:${hh.lv === 1 ? 700 : 400}`, text: hh.t, onclick: () => { const t = this.page.querySelector('#' + hh.id); if (t) t.scrollIntoView(); } }));
  }
}

// ---------------------------------------------------------------- 注册与巡检
G.NOSDisk = G.NOSRoot.Disk;
NS.hooks.hostfile = (a) => { // a = [系统编号, 进程号, 操作, 参数, 数据]：本机文件的导入导出经用户操作（系统对话框）完成，结果以消息送回
  const root = G.NOS.root; const sysid = a[0], pid = a[1], op = a[2];
  if (op === 'export') G.nosHost.saveAs(String(a[3]), String(a[4])).then((r) => root.sendTo(sysid, pid, { t: 'hostfile', op: 'export', ok: !!r.ok, path: r.path || '', canceled: !!r.canceled }));
  else if (op === 'import') G.nosHost.openFile().then((r) => root.sendTo(sysid, pid, { t: 'hostfile', op: 'import', ok: !!r.ok, name: r.name || '', data: r.data || '', canceled: !!r.canceled, dir: a[3] }));
  else return NS.mapOf({ err: 'EINVAL' }); return true;
};
G.NOSApps.classes.files = FilesApp; G.NOSApps.classes.editor = EditorApp; G.NOSApps.classes.settings = SettingsApp; G.NOSApps.classes.help = HelpApp;
G.NOSApps.register = function (ctx) {
  const desk = ctx.desk; desk.apps = Object.assign({}, G.NOSApps.classes); ctx.sheetDocs = new Map(); ctx.root.sheetHost = (a) => G.NOSSheetHost.call(ctx, a); desk.dnd = new DnD(desk);
  ctx.root.on('proj_open', (o) => { const ex = desk.windows.find((w) => w.appId === 'projection' && w.app.o.src === o.src && w.app.o.srcwin === o.srcwin); if (ex) { if (ex.minimized) ex.restore(); else desk.focus(ex); return; } const W = desk.size(); desk.open('projection', { o, title: '投送 · ' + o.title + '（来自 ' + o.src + '）', w: Math.min(W.w - 60, Math.max(520, o.w)), h: Math.min(W.h - 90, Math.max(380, o.h + 60)) }); });
  const defs = [['files', '文件管理器', 'folder'], ['spreadsheet', '电子表格', 'sheet'], ['widgets', '小组件', 'clock'], ['editor', '文本与程序编辑器', 'code'], ['browser', '浏览器', 'globe'], ['tasks', '任务管理器', 'cpu'], ['settings', '设置', 'gear'], ['help', '操作说明', 'doc']];
  desk.setIcons(defs.map(([app, label, icon]) => ({ app, label, icon, open: () => desk.launch(app) })));
  desk.startEl.querySelector('#start-head').textContent = desk.settings.name + '  ·  第 0 层';
  // 剪贴板历史：记录实际复制的文本
  for (const f of G.NOSApps.extraInit || []) f(ctx);
  document.addEventListener('copy', () => { let t = ''; const a = document.activeElement; if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA')) t = a.value.substring(a.selectionStart, a.selectionEnd); else t = String(window.getSelection()); if (t) { G.NOSClip = G.NOSClip || []; G.NOSClip.unshift({ text: t, src: '复制', t: Date.now() }); if (G.NOSClip.length > 40) G.NOSClip.pop(); ctx.root.emit('clip'); } });
};
G.NOSInspect = function (ctx) {
  const root = ctx.root, desk = ctx.desk; const systems = [{ id: 'outer', parentId: null, name: desk.settings.name, state: 'running' }]; const windows = desk.inspectWindows(); const players = [], charts = [], projections = [];
  for (const d of NS.devs.values()) { if (d.id === 'outer') continue; const rec = root.kids.get(d.id); systems.push({ id: d.id, parentId: d.parent, name: d.name, state: rec ? rec.state : d.state }); const m = d.meta || {}; for (const w of Object.values(m.windows || {})) { windows.push(w); if (w.appId === 'projection') projections.push({ windowId: w.id, systemId: d.id, sourceSystemId: w.sourceSystemId, sourceWindowId: w.sourceWindowId, sourceAppId: w.sourceAppId, state: w.state }); } for (const p of Object.values(m.players || {})) players.push(Object.assign({}, p, { systemId: d.id })); for (const c of Object.values(m.charts || {})) charts.push(Object.assign({}, c, { systemId: d.id })); }
  for (const w of desk.windows) if (w.appId === 'projection') projections.push({ windowId: w.id, systemId: 'outer', sourceSystemId: w.app.o.src, sourceWindowId: w.app.o.srcwin, sourceAppId: w.app.o.appid, state: w.minimized ? 'minimized' : w.state });
  const browsers = []; for (const w of desk.windows) if (w.appId === 'browser' && w.app.inspectTabs) browsers.push(...w.app.inspectTabs());
  return JSON.parse(JSON.stringify({ systems, windows, browsers, players, charts, projections }));
};
})(window);
