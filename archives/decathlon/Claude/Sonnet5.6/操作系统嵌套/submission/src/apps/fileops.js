// 根系统的文件操作：按类型打开、复制粘贴、回收站、拖放接收、与本机之间的导入导出。
import { parentPath, baseName, joinPath, extName } from '../os/fs.js';
import { h } from '../desktop/dom.js';

let clip = null; // {paths}

const isTrash = (p) => p === '/Trash' || p.startsWith('/Trash/');

function uniqueName(fs, dir, name) {
  if (!fs.exists(joinPath(dir, name))) return name;
  const i = name.lastIndexOf('.');
  const stem = i > 0 ? name.slice(0, i) : name, ext = i > 0 ? name.slice(i) : '';
  let n = 2;
  while (fs.exists(joinPath(dir, stem + ' (' + n + ')' + ext))) n++;
  return stem + ' (' + n + ')' + ext;
}

export const fileActions = {
  iconFor(path, dir) {
    if (dir) return path === '/Trash' ? 'trash' : 'folder';
    const e = extName(path);
    if (e === 'ns') return 'code';
    if (e === 'scene') return 'helicopter';
    if (e === 'sheet') return 'spreadsheet';
    if (e === 'snap') return 'snapshot';
    if (e === 'txt' || e === 'md' || e === 'json') return 'text';
    return 'file';
  },

  typeName(path, dir) {
    if (dir) return '文件夹';
    return { ns: '程序源文件', scene: '三维场景', sheet: '工作簿', snap: '系统快照', txt: '文本', md: '文档', json: '数据', nsb: '程序二进制' }[extName(path)] || '文件';
  },

  open(os, path) {
    const fs = os.fs;
    if (fs.isDir(path)) return os.wm.launch('files', { path });
    if (!fs.isFile(path)) return os.notify('打开失败', path + ' 不存在', 'error');
    const e = extName(path);
    if (e === 'sheet') return os.wm.launch('spreadsheet', { path });
    if (e === 'snap') return this.openSnapshot(os, path);
    if (e === 'scene') os.notify('三维场景', '根系统里以文本方式打开；拖到子系统的文件管理器中双击即可播放', 'info');
    return os.wm.launch('editor', { path });
  },

  async openSnapshot(os, path) {
    const r = await os.wm.dialog(null, {
      title: '系统快照 ' + baseName(path), message: '可以从这份快照分叉出一个新的独立子系统。要让现有子系统回到快照，请用该系统窗口上的“恢复”。',
      buttons: [{ id: 'cancel', label: '取消' }, { id: 'ok', label: '分叉出新系统', primary: true }],
    });
    if (r.button !== 'ok') return;
    const res = os.kernel.forkChild(path);
    if (res.err) os.notify('分叉失败', res.err, 'error');
    else os.notify('已分叉', '新系统 ' + res.name, 'ok');
  },

  copy(os, paths) {
    if (!paths.length) return;
    clip = { paths: [...paths] };
    os.bus.emit('fileclip');
  },

  canPaste() { return !!clip; },

  paste(os, win, dir) {
    if (!clip) return;
    for (const p of clip.paths) {
      if (!os.fs.exists(p)) { os.notify('粘贴失败', baseName(p) + ' 已不存在', 'error'); continue; }
      const name = uniqueName(os.fs, dir, baseName(p));
      const target = joinPath(dir, name);
      if (target.startsWith(p + '/')) { os.notify('粘贴失败', '不能把文件夹放进它自己内部', 'error'); continue; }
      const r = os.fs.move(p, target, true);
      if (r !== true) os.notify('复制失败', r.err, 'error');
    }
  },

  async create(os, win, dir, isDir) {
    const r = await os.wm.dialog(win, {
      title: isDir ? '新建文件夹' : '新建文本文件', message: '位置：' + dir,
      input: true, value: uniqueName(os.fs, dir, isDir ? '新建文件夹' : '新建文件.txt'),
    });
    if (r.button !== 'ok') return;
    const name = (r.value || '').trim();
    if (!name || name.includes('/')) return os.notify('无法创建', '名称不能为空，也不能包含 /', 'error');
    const p = joinPath(dir, name);
    if (os.fs.exists(p)) return os.notify('无法创建', '已存在同名项目', 'error');
    const res = isDir ? os.fs.mkdir(p) : os.fs.write(p, '');
    if (res !== true) os.notify('无法创建', res.err, 'error');
    return p;
  },

  async rename(os, win, path) {
    const r = await os.wm.dialog(win, { title: '重命名', input: true, value: baseName(path) });
    if (r.button !== 'ok') return;
    const name = (r.value || '').trim();
    if (!name || name === baseName(path)) return;
    if (name.includes('/')) return os.notify('重命名失败', '名称不能包含 /', 'error');
    const to = joinPath(parentPath(path), name);
    if (os.fs.exists(to)) return os.notify('重命名失败', '已存在同名项目', 'error');
    const res = os.fs.move(path, to, false);
    if (res !== true) os.notify('重命名失败', res.err, 'error');
  },

  async trash(os, paths) {
    const list = paths.filter((p) => os.fs.exists(p));
    if (!list.length) return;
    const permanent = list.every(isTrash);
    if (permanent) {
      const r = await os.wm.dialog(null, {
        title: '永久删除', message: '将永久删除 ' + list.length + ' 个项目，无法撤销。',
        buttons: [{ id: 'cancel', label: '取消' }, { id: 'ok', label: '永久删除', danger: true }],
      });
      if (r.button !== 'ok') return;
    }
    for (const p of list) {
      const r = os.fs.remove(p, permanent);
      if (r !== true) os.notify('删除失败', r.err, 'error');
    }
  },

  restore(os, paths) {
    for (const p of paths) {
      const r = os.fs.restore(p);
      if (r.err) os.notify('还原失败', r.err, 'error');
      else os.notify('已还原', r.path, 'ok');
    }
  },

  async emptyTrash(os, win) {
    const items = os.fs.list('/Trash') || [];
    if (!items.length) return;
    const r = await os.wm.dialog(win, {
      title: '清空回收站', message: '永久删除回收站中的 ' + items.length + ' 个项目，无法撤销。',
      buttons: [{ id: 'cancel', label: '取消' }, { id: 'ok', label: '清空', danger: true }],
    });
    if (r.button === 'ok') for (const e of items) os.fs.remove(e.path, true);
  },

  // 把若干路径打包成可跨系统传递的值
  collect(fs, paths) {
    const out = [];
    for (const p of paths) {
      const st = fs.stat(p);
      if (!st) continue;
      if (!st.dir) { out.push({ name: st.name, content: fs.read(p), dir: false }); continue; }
      const walk = (path, rel) => {
        out.push({ name: rel, content: '', dir: true });
        for (const e of fs.list(path) || []) {
          if (e.dir) walk(e.path, rel + '/' + e.name);
          else out.push({ name: rel + '/' + e.name, content: fs.read(e.path), dir: false });
        }
      };
      walk(p, st.name);
    }
    return out;
  },

  // 接收拖入的文件：重名时询问覆盖或取消；配额不足给出提示
  async receive(os, win, dir, files) {
    const clash = files.filter((f) => !f.dir && os.fs.exists(joinPath(dir, f.name)));
    if (clash.length) {
      const r = await os.wm.dialog(win, {
        title: '文件已存在', message: clash.map((f) => f.name).join('、') + ' 已在 ' + dir + ' 中。要覆盖吗？',
        buttons: [{ id: 'cancel', label: '取消' }, { id: 'ok', label: '覆盖', danger: true }],
      });
      if (r.button !== 'ok') return os.notify('已取消', '没有写入任何文件', 'info');
    }
    let n = 0;
    for (const f of files) {
      const p = joinPath(dir, f.name);
      if (f.dir) { if (!os.fs.isDir(p)) os.fs.mkdir(p); continue; }
      const r = os.fs.write(p, f.content);
      if (r === true) n++;
      else os.notify('传递失败', f.name + '：' + r.err, 'error');
    }
    if (n) os.notify('文件已接收', n + ' 个文件复制到 ' + dir, 'ok');
  },

  async exportFile(os, path) {
    const text = os.fs.read(path);
    if (text === null) return os.notify('无法保存', '只能保存单个文件', 'error');
    const target = await window.host.exportFile(baseName(path), text);
    if (target) os.notify('已保存到本机', target, 'ok');
  },

  async importFiles(os, win, dir) {
    const files = await window.host.importFiles();
    if (!files.length) return;
    await this.receive(os, win, dir, files.map((f) => ({ name: f.name, content: f.content, dir: false })));
  },

  details(os, path) {
    const st = os.fs.stat(path);
    return h('div', {}, h('p', { text: st ? st.path : path }));
  },
};
