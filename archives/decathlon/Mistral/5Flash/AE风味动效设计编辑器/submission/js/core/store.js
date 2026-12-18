// 工程 Store：状态、撤销/重做、存取、事件、选择集
import { deepClone, uid } from './util.js';
import { createEvalContext, clearEvalCaches } from './eval.js';
import { sortKeys } from './props.js';

export class Store {
  constructor(project) {
    this.project = project;
    this.version = 1;
    this.time = 0;
    this.playing = false;
    this.selection = { layers: [], keys: [], props: [], nodes: [] };
    this.undoStack = [];
    this.redoStack = [];
    this.listeners = {};
    this.evalCtx = createEvalContext(this);
    this.clipboard = null;
    this.exportMode = false;
  }

  on(evt, fn) {
    (this.listeners[evt] = this.listeners[evt] || []).push(fn);
    return () => { this.listeners[evt] = this.listeners[evt].filter(f => f !== fn); };
  }
  emit(evt, data) { (this.listeners[evt] || []).forEach(fn => fn(data)); }

  get activeComp() {
    return this.project.comps.find(c => c.id === this.project.activeComp) || this.project.comps[0];
  }

  touch() {
    this.version++;
    clearEvalCaches(this.evalCtx);
    this.emit('change');
  }

  setTime(t, opts = {}) {
    const comp = this.activeComp;
    if (!comp) return;
    t = Math.max(0, Math.min(comp.duration, t));
    if (Math.abs(t - this.time) < 1e-9 && !opts.force) return;
    this.time = t;
    this.emit('time', t);
  }

  setSelection(sel) {
    this.selection = { layers: [], keys: [], props: [], nodes: [], ...sel };
    this.emit('selection', this.selection);
  }

  // ---- 撤销/重做（快照式；一次拖动=一步，由 UI 在 dragstart/dragend 调用 beginAction/endAction）----
  snapshot() {
    return JSON.stringify(this.project);
  }
  beginAction(label) {
    this._pendingSnapshot = { label, snap: this.snapshot() };
  }
  endAction() {
    if (!this._pendingSnapshot) return;
    const { label, snap } = this._pendingSnapshot;
    this._pendingSnapshot = null;
    if (snap === JSON.stringify(this.project)) return; // 无变化
    this.undoStack.push({ label, snap });
    if (this.undoStack.length > 60) this.undoStack.shift();
    this.redoStack.length = 0;
    this.emit('history');
  }
  // 立即型操作：自动包一步
  mutate(label, fn) {
    this.beginAction(label);
    fn();
    this.touch();
    this.endAction();
  }
  undo() {
    if (!this.undoStack.length) return false;
    const cur = this.snapshot();
    const { label, snap } = this.undoStack.pop();
    this.redoStack.push({ label, snap: cur });
    this.project = JSON.parse(snap);
    this.afterHistoryRestore(label);
    return true;
  }
  redo() {
    if (!this.redoStack.length) return false;
    const cur = this.snapshot();
    const { label, snap } = this.redoStack.pop();
    this.undoStack.push({ label, snap: cur });
    this.project = JSON.parse(snap);
    this.afterHistoryRestore(label);
    return true;
  }
  afterHistoryRestore(label) {
    // 清理失效引用
    const comp = this.activeComp;
    if (comp) {
      const ids = new Set(comp.layers.map(l => l.id));
      this.selection.layers = this.selection.layers.filter(id => ids.has(id));
      this.time = Math.min(this.time, comp.duration);
    }
    this.touch();
    this.emit('history');
    this.emit('project-loaded');
  }

  // ---- 存取 ----
  serialize() {
    return JSON.stringify({ format: 'ae-editor-project', version: 1, project: this.project }, null, 1);
  }
  loadFromJSON(text) {
    const data = JSON.parse(text);
    const proj = data.project || data;
    if (!proj.comps || !Array.isArray(proj.comps)) throw new Error('不是有效的工程文件');
    this.project = proj;
    if (!this.project.comps.find(c => c.id === this.project.activeComp)) {
      this.project.activeComp = this.project.comps[0]?.id;
    }
    this.time = 0;
    this.selection = { layers: [], keys: [], props: [], nodes: [] };
    this.undoStack.length = 0;
    this.redoStack.length = 0;
    this.touch();
    this.emit('project-loaded');
  }

  // ---- 关键帧辅助 ----
  sortAllKeys() {
    const walk = (obj) => {
      if (!obj || typeof obj !== 'object') return;
      if (obj.type && Array.isArray(obj.keys)) sortKeys(obj);
      for (const v of Object.values(obj)) if (v && typeof v === 'object') walk(v);
    };
    walk(this.project);
  }
}

export function nextKeyTime(prop, time, dir) {
  const keys = prop.keys;
  if (!keys.length) return null;
  if (dir > 0) {
    const k = keys.find(k => k.time > time + 1e-4);
    return k ? k.time : null;
  } else {
    for (let i = keys.length - 1; i >= 0; i--) if (keys[i].time < time - 1e-4) return keys[i].time;
    return null;
  }
}
