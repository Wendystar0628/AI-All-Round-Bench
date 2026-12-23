// 全局状态：工程、当前时间、选择、撤销重做、事件
import { newProject } from './project.js';
import { Scene } from './eval.js';
import { isProp, hasKeys, setKey, cloneVal } from './anim.js';
import { walk } from './eval.js';

class Store {
  constructor() {
    this.listeners = {};
    this.project = newProject();
    this.scene = new Scene(this.project);
    this.time = 0;
    this.compId = this.project.activeComp;
    this.selection = []; // 图层 id
    this.selectedKeys = []; // {o, p, id}
    this.focusProps = []; // {o, p}：曲线视图显示的属性
    this.selectedNodes = [];
    this.undoStack = [];
    this.redoStack = [];
    this.rev = 1;
    this.editing = null;
    this.dirty = false;
    this.playing = false;
    this.exporting = false;
    this.view = {
      mode: 'camera', overlays: true, grid: false, wireframe: false, resolution: 1,
      zoom: 'fit', pan: [0, 0], safe: false, tool: 'select',
      orbit: { yaw: -35, pitch: -22, dist: 1.5, target: null },
    };
  }
  on(evt, fn) { (this.listeners[evt] = this.listeners[evt] || []).push(fn); }
  emit(evt, data) { for (const fn of this.listeners[evt] || []) fn(data); }

  get comp() {
    return this.project.comps[this.compId] || this.project.comps[this.project.compOrder[0]];
  }
  layer(id) { return this.comp.layers.find((l) => l.id === id) || null; }
  selectedLayers() { return this.selection.map((id) => this.layer(id)).filter(Boolean); }
  get primary() { return this.layer(this.selection[this.selection.length - 1]); }

  setProject(p) {
    this.project = p;
    this.scene.setProject(p);
    this.compId = p.activeComp && p.comps[p.activeComp] ? p.activeComp : p.compOrder[0];
    this.time = 0;
    this.selection = []; this.selectedKeys = []; this.focusProps = []; this.selectedNodes = [];
    this.undoStack = []; this.redoStack = [];
    this.editing = null;
    this.touch('project');
    this.emit('selection');
    this.emit('time');
  }
  openComp(id) {
    if (!this.project.comps[id]) return;
    this.compId = id;
    this.project.activeComp = id;
    this.selection = []; this.selectedKeys = []; this.focusProps = []; this.selectedNodes = [];
    const c = this.comp;
    if (this.time >= c.duration) this.time = 0;
    this.touch('project');
    this.emit('selection');
    this.emit('time');
  }
  setTime(t, { snap = true } = {}) {
    const c = this.comp;
    if (snap) t = Math.round(t * c.fps) / c.fps;
    t = Math.max(0, Math.min(c.duration - 1 / c.fps, t));
    if (t === this.time) return;
    this.time = t;
    this.emit('time');
  }
  select(ids, { toggle = false, add = false } = {}) {
    if (!Array.isArray(ids)) ids = ids ? [ids] : [];
    if (toggle) {
      for (const id of ids) {
        const i = this.selection.indexOf(id);
        if (i >= 0) this.selection.splice(i, 1); else this.selection.push(id);
      }
    } else if (add) {
      for (const id of ids) if (!this.selection.includes(id)) this.selection.push(id);
    } else this.selection = ids.slice();
    this.selectedKeys = [];
    this.emit('selection');
  }
  // 内容已改变：清缓存并通知
  touch(what = 'value') {
    this.rev++;
    this.scene.clear();
    this.emit('change', what);
  }

  // ---------- 撤销 ----------
  snapshot() { return JSON.stringify({ project: this.project, compId: this.compId }); }
  begin(label = '编辑') {
    if (this.editing) return;
    this.editing = { label, before: this.snapshot() };
  }
  end() {
    const e = this.editing;
    if (!e) return;
    this.editing = null;
    const now = this.snapshot();
    if (now !== e.before) {
      this.undoStack.push({ label: e.label, state: e.before });
      if (this.undoStack.length > 200) this.undoStack.shift();
      this.redoStack = [];
      this.dirty = true;
      this.emit('history');
    }
  }
  cancel() {
    const e = this.editing;
    if (!e) return;
    this.editing = null;
    this.restore(e.before);
  }
  commit(label, fn, what = 'project') {
    const nested = !!this.editing;
    if (!nested) this.begin(label);
    let result;
    try { result = fn(this.project); } finally {
      this.touch(what);
      if (!nested) this.end();
    }
    return result;
  }
  restore(state) {
    const s = JSON.parse(state);
    this.project = s.project;
    this.scene.setProject(this.project);
    this.compId = this.project.comps[s.compId] ? s.compId : this.project.compOrder[0];
    this.selection = this.selection.filter((id) => this.comp.layers.some((l) => l.id === id));
    this.selectedKeys = [];
    this.focusProps = this.focusProps.filter((f) => this.scene.prop(this.comp, f.o, f.p));
    this.touch('project');
    this.emit('selection');
  }
  undo() {
    if (this.editing) this.end();
    const u = this.undoStack.pop();
    if (!u) return null;
    this.redoStack.push({ label: u.label, state: this.snapshot() });
    this.restore(u.state);
    this.emit('history');
    return u.label;
  }
  redo() {
    const r = this.redoStack.pop();
    if (!r) return null;
    this.undoStack.push({ label: r.label, state: this.snapshot() });
    this.restore(r.state);
    this.emit('history');
    return r.label;
  }

  // ---------- 属性读写（所有入口统一走这里） ----------
  prop(o, p, comp = this.comp) { return this.scene.prop(comp, o, p); }
  value(o, p, t = this.time, comp = this.comp) { return this.scene.value(comp, o, p, t); }
  frameTime(t = this.time) { const f = this.comp.fps; return Math.round(t * f) / f; }
  // 有关键帧时只在当前时刻写关键帧，否则写静态值
  writeProp(prop, value, t = this.frameTime()) {
    if (!isProp(prop)) return;
    if (hasKeys(prop)) setKey(prop, t, value);
    else prop.value = cloneVal(value);
  }
  setValue(o, p, value, label = '修改属性') {
    this.commit(label, () => {
      const prop = this.prop(o, p);
      if (prop) this.writeProp(prop, value);
    }, 'value');
  }
  setPlain(o, path, value, label = '修改设置') {
    this.commit(label, () => {
      const owner = this.scene.owner(this.comp, o);
      const i = path.lastIndexOf('.');
      const target = i < 0 ? owner : walk(owner, path.slice(0, i));
      if (target) target[i < 0 ? path : path.slice(i + 1)] = value;
    });
  }
}

export const store = new Store();
