// 根系统服务：实时数据连接、跨层投送（根作为目标）、跨系统拖放、剪贴板、播放器状态汇报。
import { toVM } from '../vm/values.js';

const vmObj = (o) => Object.assign(Object.create(null), o);
const under = (path, prefix) => prefix.every((k, i) => path[i] === k);

export function parseRange(text) {
  const m = /^\s*\$?([A-Za-z])\$?(\d{1,3})\s*(?::\s*\$?([A-Za-z])\$?(\d{1,3}))?\s*$/.exec(String(text || ''));
  if (!m) return null;
  const c1 = m[1].toUpperCase().charCodeAt(0) - 65;
  const r1 = Number(m[2]) - 1;
  const c2 = m[3] ? m[3].toUpperCase().charCodeAt(0) - 65 : c1;
  const r2 = m[4] ? Number(m[4]) - 1 : r1;
  if (r1 < 0 || r2 < 0 || r1 >= 200 || r2 >= 200) return null;
  return { c1: Math.min(c1, c2), c2: Math.max(c1, c2), r1: Math.min(r1, r2), r2: Math.max(r1, r2) };
}

export class Services {
  constructor(os) {
    this.os = os;
    this.reset();
  }

  reset() {
    this.subs = new Map();
    this.nextSub = 1;
    this.projections = new Map();
    this.nextView = 1;
    this.paused = new Set();
    this.clipboard = [];
    this.reports = new Map();
  }

  get kernel() { return this.os.kernel; }
  get nodes() { return this.os.nodes; }

  // ———— 剪贴板 ————
  clipboardSet(text, kind) {
    if (!text) return;
    if (this.clipboard.length && this.clipboard[0].text === text) return;
    this.clipboard.unshift({ text, kind: kind || '文本', at: this.kernel.now });
    if (this.clipboard.length > 30) this.clipboard.pop();
    this.os.bus.emit('clipboard');
  }
  clipboardGet() { return this.clipboard.length ? this.clipboard[0].text : ''; }

  // ———— 实时数据连接 ————
  dataSources() {
    return this.os.documents().map((d) => vmObj({ doc: d.docId, title: d.title(), dirty: d.dirty }));
  }

  dataConnect(req) {
    const doc = this.os.documents().find((d) => d.docId === req.args.doc);
    if (!doc) return this.kernel.replyDown(req, vmObj({ err: '数据源已关闭，请重新选择工作簿' }));
    const range = parseRange(req.args.range);
    if (!range) return this.kernel.replyDown(req, vmObj({ err: '区域写法无效，例如 A1:D4' }));
    const sub = { id: 's' + this.nextSub++, path: req.path.slice(), pid: req.pid, doc: doc.docId, range, version: 1 };
    this.subs.set(sub.id, sub);
    this.kernel.replyDown(req, vmObj({ sub: sub.id, version: sub.version, values: toVM(doc.rangeValues(range)), title: doc.title() }));
    this.os.bus.emit('subs');
  }

  dataDisconnect(req) {
    const sub = this.subs.get(req.args.sub);
    if (sub && sub.path.join('/') === req.path.join('/')) this.subs.delete(sub.id);
    this.kernel.replyDown(req, true);
    this.os.bus.emit('subs');
  }

  // 工作簿每次提交并重算完成后调用：发布该区域的新版本
  publish(doc) {
    for (const sub of this.subs.values()) {
      if (sub.doc !== doc.docId) continue;
      sub.version += 1;
      const data = vmObj({ type: 'data', sub: sub.id, version: sub.version, values: toVM(doc.rangeValues(sub.range)), title: doc.title() });
      if (!this.kernel.sendDown(sub.path, vmObj({ type: 'msg', pid: sub.pid, data }))) this.subs.delete(sub.id);
    }
  }

  documentClosed(docId) {
    for (const sub of [...this.subs.values()]) {
      if (sub.doc !== docId) continue;
      this.kernel.sendDown(sub.path, vmObj({ type: 'msg', pid: sub.pid, data: vmObj({ type: 'data', sub: sub.id, closed: true }) }));
      this.subs.delete(sub.id);
    }
  }

  removeUnder(path, views) {
    for (const sub of [...this.subs.values()]) if (under(sub.path, path)) this.subs.delete(sub.id);
    if (views) for (const [view, pj] of [...this.projections]) if (under(pj.path, path)) this.closeProjection(view, false);
    for (const key of [...this.reports.keys()]) {
      const node = this.nodes.byId.get(key.split(':')[0]);
      if (!node) this.reports.delete(key);
    }
  }

  subtreeReset(path, skipViews) {
    for (const sub of [...this.subs.values()]) if (under(sub.path, path)) this.subs.delete(sub.id);
    for (const p of [...this.paused]) if (under(p.split('/'), path)) this.paused.delete(p);
    if (!skipViews) {
      for (const [view, pj] of this.projections) {
        if (under(pj.path, path)) this.kernel.sendDown(pj.path, vmObj({ type: 'view.add', pid: pj.pid, win: pj.win, view, w: pj.w, h: pj.h, up: pj.up }));
      }
    }
  }

  // 子树恢复快照后：投送窗口保持原来的位置，重新对应到恢复出的同一来源窗口
  reattach(c) {
    for (const [view, pj] of this.projections) {
      if (pj.path[0] !== c.key) continue;
      c.queue.push(vmObj({ type: 'view.add', path: pj.path.slice(1), pid: pj.pid, win: pj.win, view, w: pj.w, h: pj.h, up: pj.up }));
    }
  }

  procGone() {}
  procGoneAt(path, pid) {
    const p = path.join('/');
    for (const sub of [...this.subs.values()]) if (sub.pid === pid && sub.path.join('/') === p) this.subs.delete(sub.id);
  }

  // ———— 投送（根桌面为目标） ————
  projectionRequest(req) {
    const a = req.args;
    const src = req.path.join('/');
    for (const [view, pj] of this.projections) {
      if (pj.path.join('/') === src && pj.pid === req.pid && pj.win === a.win) {
        this.os.wm.focusProjection(view);
        return this.kernel.replyDown(req, vmObj({ view }));
      }
    }
    if (req.op === 'project.focus') return this.kernel.replyDown(req, vmObj({ err: '投送已结束' }));
    const view = 'proj:0.' + this.nextView++;
    const node = this.nodes.find(this.nodes.root, req.path);
    const pj = {
      path: req.path.slice(), pid: req.pid, win: a.win, title: a.title, app: a.app, up: req.path.length,
      sourceSystem: node ? node.id : a.systemName, w: 0, h: 0, ready: false, paused: false,
    };
    pj.paused = this.isPaused(pj.path);
    this.projections.set(view, pj);
    this.os.wm.openProjection(view, pj);
    this.kernel.replyDown(req, vmObj({ view }));
  }

  projReady(view, w, h) {
    const pj = this.projections.get(view);
    if (!pj) return;
    const first = !pj.ready;
    if (!first && pj.w === w && pj.h === h) return;
    pj.w = w;
    pj.h = h;
    pj.ready = true;
    this.kernel.sendDown(pj.path, vmObj(first
      ? { type: 'view.add', pid: pj.pid, win: pj.win, view, w, h, up: pj.up }
      : { type: 'view.resize', view, w, h }));
  }

  projInput(view, ev) {
    const pj = this.projections.get(view);
    if (!pj || pj.paused) return false;
    return this.kernel.sendDown(pj.path, vmObj({ type: 'viewinput', view, ev: toVM(ev) }));
  }

  closeProjection(view, byTarget) {
    const pj = this.projections.get(view);
    if (!pj) return;
    this.projections.delete(view);
    this.kernel.sendDown(pj.path, vmObj({ type: 'view.remove', view }));
    this.os.display.apply(this.nodes.root, { op: 'drop', view });
    this.os.display.apply(this.nodes.root, { op: 'drop', id: view });
    if (!byTarget) this.os.wm.closeProjectionWindow(view);
  }

  isPaused(path) {
    for (let i = 1; i <= path.length; i++) if (this.paused.has(path.slice(0, i).join('/'))) return true;
    return false;
  }

  updateProjections(path, state) {
    const key = path.join('/');
    if (state === 'paused') this.paused.add(key); else this.paused.delete(key);
    for (const [view, pj] of [...this.projections]) {
      if (!under(pj.path, path)) continue;
      if (state === 'stopped' || state === 'error' || state === 'closed') { this.closeProjection(view, false); continue; }
      pj.paused = this.isPaused(pj.path);
      this.os.wm.updateProjection(view, pj);
    }
  }

  // ———— 跨系统拖放 ————
  dndBegin(req) {
    const node = this.nodes.find(this.nodes.root, req.path);
    const files = JSON.parse(JSON.stringify(req.args.files || []));
    this.os.input.startFileDrag(files, node ? node.id : '子系统');
    this.kernel.replyDown(req, true);
  }

  dndTarget(text, ok) { this.os.input.dragTarget(text, ok !== false); }

  // ———— 播放器、图表状态汇报（window.bench.inspect 使用） ————
  benchReport(req) {
    const node = this.nodes.find(this.nodes.root, req.path);
    if (!node) return;
    const info = JSON.parse(JSON.stringify(req.args));
    info.systemId = node.id;
    info.pid = req.pid;
    if (info.gone) this.reports.delete(node.id + ':' + info.windowId);
    else this.reports.set(node.id + ':' + info.windowId, info);
  }
}
