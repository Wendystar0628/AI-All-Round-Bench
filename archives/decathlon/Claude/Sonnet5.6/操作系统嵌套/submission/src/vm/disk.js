// 虚拟磁盘：键值存储，配额沿父链逐级约束（子系统磁盘嵌在父磁盘里）。
import { Disk } from './values.js';

export function entrySize(k, v) {
  if (v === undefined) return 0;
  let n = k.length * 2 + 32;
  if (typeof v === 'string') n += v.length * 2;
  else if (v instanceof Disk) n += v.used;
  else n += JSON.stringify(v ?? null).length * 2;
  return n;
}

export function diskPut(d, key, value) {
  const old = d.map.get(key);
  if (old === value && value instanceof Disk) return true;
  const delta = entrySize(key, value) - entrySize(key, old);
  if (delta > 0) {
    for (let p = d; p; p = p.parent) if (p.used + delta > p.quota) return false;
  }
  if (old instanceof Disk && old !== value) old.parent = null;
  if (value instanceof Disk) value.parent = d;
  d.map.set(key, value);
  for (let p = d; p; p = p.parent) p.used += delta;
  return true;
}

export function diskDel(d, key) {
  const old = d.map.get(key);
  if (old === undefined) return false;
  const delta = -entrySize(key, old);
  if (old instanceof Disk) old.parent = null;
  d.map.delete(key);
  for (let p = d; p; p = p.parent) p.used += delta;
  return true;
}
