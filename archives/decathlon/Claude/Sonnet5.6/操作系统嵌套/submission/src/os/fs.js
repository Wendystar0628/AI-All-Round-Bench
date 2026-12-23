// 根系统文件系统：与子系统内核相同的键值布局（目录键以 / 结尾，~路径 保存修改时间）。
import { Disk } from '../vm/values.js';
import { diskPut, diskDel } from '../vm/disk.js';

export function normPath(path) {
  if (typeof path !== 'string' || path === '') return '/';
  const out = [];
  for (const s of path.split('/')) {
    if (s === '' || s === '.') continue;
    if (s === '..') { out.pop(); continue; }
    out.push(s);
  }
  return '/' + out.join('/');
}
export const baseName = (p) => p.slice(p.lastIndexOf('/') + 1);
export const parentPath = (p) => { const i = p.lastIndexOf('/'); return i <= 0 ? '/' : p.slice(0, i); };
export const joinPath = (d, n) => (d === '/' ? '/' + n : d + '/' + n);
export const extName = (p) => { const n = baseName(p); const i = n.lastIndexOf('.'); return i < 0 ? '' : n.slice(i + 1).toLowerCase(); };

export class FileSystem {
  constructor(quota, clock) {
    this.disk = new Disk(quota);
    this.clock = clock;
    this.watchers = new Set();
    this.onChange = () => {};
    this.originals = new Map(); // 回收站项目 → 原路径
  }

  notify(path) {
    for (const w of this.watchers) w(path);
    this.onChange(path);
  }

  isDir(p) { return p === '/' || this.disk.map.has(p + '/'); }
  isFile(p) { return typeof this.disk.map.get(p) === 'string'; }
  exists(p) { p = normPath(p); return this.isDir(p) || this.isFile(p); }
  mtime(p) { return this.disk.map.get('~' + p) ?? 0; }

  read(p) {
    p = normPath(p);
    const v = this.disk.map.get(p);
    return typeof v === 'string' ? v : null;
  }

  write(p, text) {
    p = normPath(p);
    if (p === '/' || this.isDir(p)) return { err: '目标是目录' };
    if (!this.isDir(parentPath(p))) return { err: '目录不存在 ' + parentPath(p) };
    if (!diskPut(this.disk, p, String(text))) return { err: '存储配额不足' };
    diskPut(this.disk, '~' + p, this.clock());
    this.notify(p);
    return true;
  }

  stat(p) {
    p = normPath(p);
    if (this.isFile(p)) return { name: baseName(p), path: p, dir: false, size: this.disk.map.get(p).length * 2, mtime: this.mtime(p) };
    if (this.isDir(p)) return { name: baseName(p), path: p, dir: true, size: 0, mtime: this.mtime(p) };
    return null;
  }

  list(p) {
    p = normPath(p);
    if (!this.isDir(p)) return null;
    const prefix = p === '/' ? '/' : p + '/';
    const seen = new Set();
    const out = [];
    for (const k of this.disk.map.keys()) {
      if (!k.startsWith(prefix) || k.length === prefix.length) continue;
      const rest = k.slice(prefix.length);
      const i = rest.indexOf('/');
      const name = i < 0 ? rest : rest.slice(0, i);
      if (seen.has(name)) continue;
      seen.add(name);
      out.push(this.stat(prefix + name));
    }
    out.sort((a, b) => (a.dir === b.dir ? a.name.localeCompare(b.name, 'zh') : a.dir ? -1 : 1));
    return out;
  }

  mkdir(p) {
    p = normPath(p);
    if (this.exists(p)) return { err: '已存在同名项目' };
    if (!this.isDir(parentPath(p))) return { err: '上级目录不存在' };
    if (!diskPut(this.disk, p + '/', '')) return { err: '存储配额不足' };
    diskPut(this.disk, '~' + p, this.clock());
    this.notify(p);
    return true;
  }

  keysUnder(p) {
    const prefix = p + '/';
    return [...this.disk.map.keys()].filter((k) => k.startsWith(prefix));
  }

  remove(p, permanent) {
    p = normPath(p);
    if (p === '/' || p === '/System' || p === '/Trash') return { err: '系统目录不能删除' };
    if (!this.exists(p)) return { err: '不存在' };
    if (!permanent && !p.startsWith('/Trash/')) {
      if (!this.isDir('/Trash')) this.mkdir('/Trash');
      let target = '/Trash/' + baseName(p);
      let n = 1;
      while (this.exists(target)) target = '/Trash/' + (++n) + '-' + baseName(p);
      const r = this.move(p, target, false);
      if (r === true) this.originals.set(target, p);
      return r;
    }
    if (this.isFile(p)) {
      diskDel(this.disk, p);
      diskDel(this.disk, '~' + p);
    } else {
      for (const k of this.keysUnder(p)) { diskDel(this.disk, k); diskDel(this.disk, '~' + k); }
      diskDel(this.disk, p + '/');
    }
    this.originals.delete(p);
    this.notify(p);
    return true;
  }

  restore(p) {
    p = normPath(p);
    if (!p.startsWith('/Trash/') || !this.exists(p)) return { err: '不在回收站中' };
    let target = this.originals.get(p) || '/Documents/' + baseName(p);
    if (!this.isDir(parentPath(target))) target = '/Documents/' + baseName(target);
    let t = target;
    let n = 1;
    while (this.exists(t)) {
      const b = baseName(target);
      const i = b.lastIndexOf('.');
      n += 1;
      t = joinPath(parentPath(target), i > 0 ? b.slice(0, i) + ' (' + n + ')' + b.slice(i) : b + ' (' + n + ')');
    }
    const r = this.move(p, t, false);
    if (r === true) this.originals.delete(p);
    return r === true ? { path: t } : r;
  }

  move(from, to, copy) {
    from = normPath(from);
    to = normPath(to);
    if (from === to) return { err: '源与目标相同' };
    if (to.startsWith(from + '/')) return { err: '不能放到自身内部' };
    if (!this.isDir(parentPath(to))) return { err: '目标目录不存在' };
    if (this.isFile(from)) {
      if (this.isDir(to)) return { err: '目标是目录' };
      if (!diskPut(this.disk, to, this.disk.map.get(from))) return { err: '存储配额不足' };
      diskPut(this.disk, '~' + to, this.clock());
      if (!copy) { diskDel(this.disk, from); diskDel(this.disk, '~' + from); }
    } else if (this.isDir(from)) {
      if (this.exists(to)) return { err: '目标已存在' };
      const keys = [from + '/', ...this.keysUnder(from).filter((k) => k !== from + '/')];
      for (const k of keys) {
        const nk = to + k.slice(from.length);
        if (!diskPut(this.disk, nk, this.disk.map.get(k))) return { err: '存储配额不足' };
      }
      if (!copy) for (const k of keys) diskDel(this.disk, k);
    } else {
      return { err: '源文件不存在' };
    }
    this.notify(from);
    this.notify(to);
    return true;
  }

  serialize() {
    const e = [];
    for (const [k, v] of this.disk.map) if (typeof v !== 'object') e.push([k, v]);
    return JSON.stringify({ e, originals: [...this.originals] });
  }

  load(text) {
    const d = JSON.parse(text);
    for (const [k, v] of d.e) diskPut(this.disk, k, v);
    this.originals = new Map(d.originals || []);
  }
}
