// 根桌面窗口管理：层叠、焦点、移动缩放、半屏吸附、最小化最大化、对话框与菜单。
import { h, icon, button, clear } from './dom.js';
import { APPS } from '../apps/index.js';
import { SystemWindows } from './syswin.js';

const MIN_W = 300;
const MIN_H = 180;

export class WindowManager {
  constructor(os, layer) {
    this.os = os;
    this.layer = layer;
    this.wins = new Map(); // id → 窗口
    this.order = [];
    this.next = 1;
    this.focused = null;
    this.cascade = 0;
    this.preview = h('div', { class: 'snap-preview' });
    layer.append(this.preview);
    this.projections = new Map();
    this.programs = new Map();
    this.systems = new SystemWindows(this);
    os.bus.on('children', () => this.systems.sync());
    window.addEventListener('resize', () => this.onResize());
    window.addEventListener('keydown', (e) => {
      if (e.altKey && e.key === 'F4' && this.focused) { e.preventDefault(); this.close(this.focused); }
    }, true);
  }

  area() { return { w: this.layer.clientWidth, h: this.layer.clientHeight }; }

  emit() { this.os.bus.emit('windows'); }

  place(w, ht) {
    const a = this.area();
    w = Math.min(w, a.w - 12);
    ht = Math.min(ht, a.h - 8);
    this.cascade = (this.cascade + 1) % 8;
    const x = Math.max(0, Math.min(110 + this.cascade * 30, a.w - w - 6));
    const y = Math.max(0, Math.min(14 + this.cascade * 26, a.h - ht - 4));
    return { x, y, w, h: ht };
  }

  create(opts) {
    const num = this.next++;
    const id = 'outer:w' + num;
    const g = opts.rect || this.place(opts.w || 640, opts.h || 440);
    const titleText = h('span', { class: 'win-title-text', text: opts.title });
    const titleIcon = h('span', { class: 'win-title-icon' }, icon(opts.icon || 'file', 16));
    const chip = h('span', { class: 'win-chip', text: opts.level || 'L1', title: opts.levelTitle || '根系统（第 1 层）的窗口' });
    const win = {
      num, id, appId: opts.appId, title: opts.title, icon: opts.icon || 'file', kind: opts.kind || 'app',
      x: g.x, y: g.y, w: g.w, h: g.h, minW: opts.minW || MIN_W, minH: opts.minH || MIN_H, state: 'normal', before: 'normal',
      restoreRect: null, proc: opts.proc || null, instance: null, canClose: null, closers: [], resizers: [], forwardEl: null, dirty: false,
    };
    const mkBtn = (testid, label, ic, fn, cls) => {
      const b = button('', { testid, title: label, icon: ic, class: 'win-btn ' + (cls || ''), onclick: (e) => { e.stopPropagation(); fn(); }, iconSize: 13 });
      b.setAttribute('data-window-id', id);
      return b;
    };
    const maxBtn = mkBtn('window-maximize', '最大化', 'max', () => this.toggleMax(win));
    const bar = h('div', { class: 'win-bar', 'data-testid': 'window-titlebar', 'data-window-id': id },
      titleIcon, titleText, chip, h('span', { class: 'spacer' }),
      mkBtn('window-minimize', '最小化', 'min', () => this.minimize(win)),
      maxBtn,
      mkBtn('window-close', '关闭', 'close', () => this.close(win), 'close'));
    const body = h('div', { class: 'win-body' });
    const el = h('div', {
      class: 'win ' + (opts.className || ''), 'data-testid': 'app-window', 'data-app-id': opts.appId, 'data-window-id': id,
      'data-system-id': 'outer', 'data-title': opts.title, 'data-state': 'normal',
    }, bar, body);
    for (const k in opts.attrs || {}) el.setAttribute(k, opts.attrs[k]);
    for (const edge of ['n', 's', 'e', 'w', 'ne', 'nw', 'sw', 'se']) {
      const grip = h('div', { class: 'grip grip-' + edge, 'data-testid': edge === 'se' ? 'window-resize' : 'window-resize-' + edge, 'data-window-id': id });
      this.bindResize(win, grip, edge);
      el.append(grip);
    }
    Object.assign(win, { el, body, bar, titleText, titleIcon, maxBtn });
    // 窗口里的控件补充所属系统与窗口标识
    const annotate = (root) => {
      const list = root.matches?.('[data-testid]') ? [root] : [];
      for (const x of [...list, ...root.querySelectorAll?.('[data-testid]') || []]) {
        if (x.classList.contains('dsp-hit') || x.closest('.dsp-screen')) continue;
        if (!x.hasAttribute('data-window-id')) x.setAttribute('data-window-id', id);
        if (!x.hasAttribute('data-system-id')) x.setAttribute('data-system-id', 'outer');
      }
    };
    const observer = new MutationObserver((muts) => { for (const m of muts) for (const n of m.addedNodes) if (n.nodeType === 1) annotate(n); });
    observer.observe(el, { childList: true, subtree: true });
    win.closers.push(() => observer.disconnect());
    annotate(el);
    el.addEventListener('pointerdown', () => this.focus(win), true);
    this.bindMove(win, bar);
    this.wins.set(id, win);
    this.order.push(win);
    this.layer.append(el);
    this.applyGeometry(win);
    this.focus(win);
    return win;
  }

  setTitle(win, title) {
    if (win.title === title) return;
    win.title = title;
    win.titleText.textContent = title + (win.dirty ? '  •  未保存' : '');
    win.el.setAttribute('data-title', title);
    this.emit();
  }

  setDirty(win, dirty) {
    if (win.dirty === dirty) return;
    win.dirty = dirty;
    win.titleText.textContent = win.title + (dirty ? '  •  未保存' : '');
    win.el.setAttribute('data-dirty', dirty ? 'true' : 'false');
    this.emit();
  }

  // ———————————————— 层叠与焦点 ————————————————
  restack() {
    this.order.forEach((w, i) => { w.el.style.zIndex = 10 + i; });
  }

  focus(win) {
    if (!win || !this.wins.has(win.id)) return;
    const i = this.order.indexOf(win);
    if (i !== this.order.length - 1) {
      this.order.splice(i, 1);
      this.order.push(win);
    }
    this.restack();
    if (this.focused === win) return;
    if (this.focused) {
      this.focused.el.classList.remove('focused');
      this.focused.el.setAttribute('data-focused', 'false');
    }
    this.focused = win;
    win.el.classList.add('focused');
    win.el.setAttribute('data-focused', 'true');
    // 键盘输入只给获得焦点的窗口
    const active = document.activeElement;
    if (active && active !== document.body && !win.el.contains(active)) active.blur();
    if (win.forwardEl) this.os.input.focusElement(win.forwardEl);
    else { this.os.input.blur(); win.instance?.focus?.(); }
    this.emit();
  }

  focusDesktop() {
    if (this.focused) {
      this.focused.el.classList.remove('focused');
      this.focused.el.setAttribute('data-focused', 'false');
    }
    this.focused = null;
    const active = document.activeElement;
    if (active && active !== document.body) active.blur();
    this.os.input.blur();
    this.emit();
  }

  focusTop() {
    this.focused = null;
    for (let i = this.order.length - 1; i >= 0; i--) {
      if (this.order[i].state !== 'min') { this.focus(this.order[i]); return; }
    }
    this.os.input.blur();
    this.emit();
  }

  // ———————————————— 状态 ————————————————
  setState(win, state) {
    win.state = state;
    win.el.setAttribute('data-state', state);
    win.el.classList.toggle('minimized', state === 'min');
    win.el.classList.toggle('maximized', state === 'max');
    win.el.classList.toggle('snapped', state === 'left' || state === 'right');
    win.maxBtn.replaceChildren(icon(state === 'max' ? 'unmax' : 'max', 13));
    win.maxBtn.title = state === 'max' ? '还原' : '最大化';
  }

  applyGeometry(win) {
    const a = this.area();
    let { x, y, w, h: ht } = win;
    const st = win.state === 'min' ? win.before : win.state;
    if (st === 'max') { x = 0; y = 0; w = a.w; ht = a.h; }
    else if (st === 'left') { x = 0; y = 0; w = Math.floor(a.w / 2); ht = a.h; }
    else if (st === 'right') { x = Math.floor(a.w / 2); y = 0; w = a.w - x; ht = a.h; }
    if (st !== 'normal') Object.assign(win, { x, y, w, h: ht });
    const s = win.el.style;
    s.left = x + 'px';
    s.top = y + 'px';
    s.width = w + 'px';
    s.height = ht + 'px';
    for (const fn of win.resizers) fn();
  }

  minimize(win) {
    if (win.state === 'min') return;
    win.before = win.state;
    this.setState(win, 'min');
    if (this.focused === win) {
      win.el.classList.remove('focused');
      this.focusTop();
    }
    this.emit();
  }

  restore(win) {
    if (win.state === 'min') {
      this.setState(win, win.before);
      this.applyGeometry(win);
    }
    this.focus(win);
    this.emit();
  }

  saveRect(win) {
    if (win.state === 'normal') win.restoreRect = { x: win.x, y: win.y, w: win.w, h: win.h };
  }

  snap(win, side) {
    this.saveRect(win);
    this.setState(win, side);
    this.applyGeometry(win);
    this.emit();
  }

  unsnap(win) {
    this.setState(win, 'normal');
    if (win.restoreRect) Object.assign(win, win.restoreRect);
    this.applyGeometry(win);
    this.emit();
  }

  toggleMax(win) {
    if (win.state === 'max') this.unsnap(win);
    else this.snap(win, 'max');
    this.focus(win);
  }

  bindMove(win, bar) {
    bar.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest('button')) return;
      e.preventDefault();
      const start = { x: e.clientX, y: e.clientY, wx: win.x, wy: win.y };
      let moved = false;
      let zone = null;
      try { bar.setPointerCapture(e.pointerId); } catch { /* 合成事件 */ }
      const layerRect = this.layer.getBoundingClientRect();
      const move = (ev) => {
        const dx = ev.clientX - start.x, dy = ev.clientY - start.y;
        if (!moved && Math.abs(dx) + Math.abs(dy) < 4) return;
        if (!moved && win.state !== 'normal') {
          const frac = (start.x - layerRect.left - win.x) / win.w;
          const r = win.restoreRect || { w: Math.round(win.w * 0.6), h: Math.round(win.h * 0.6) };
          this.setState(win, 'normal');
          win.w = r.w;
          win.h = r.h;
          win.x = Math.round(ev.clientX - layerRect.left - r.w * frac);
          win.y = Math.max(0, ev.clientY - layerRect.top - 16);
          start.wx = win.x - dx;
          start.wy = win.y - dy;
        }
        moved = true;
        const a = this.area();
        win.x = Math.round(Math.max(90 - win.w, Math.min(start.wx + dx, a.w - 70)));
        win.y = Math.round(Math.max(0, Math.min(start.wy + dy, a.h - 34)));
        this.applyGeometry(win);
        const px = ev.clientX - layerRect.left, py = ev.clientY - layerRect.top;
        zone = px <= 8 ? 'left' : px >= a.w - 8 ? 'right' : py <= 3 ? 'max' : null;
        const p = this.preview;
        if (zone) {
          p.style.display = 'block';
          p.style.left = (zone === 'right' ? a.w / 2 : 0) + 6 + 'px';
          p.style.top = '6px';
          p.style.width = (zone === 'max' ? a.w : a.w / 2) - 12 + 'px';
          p.style.height = a.h - 12 + 'px';
        } else p.style.display = 'none';
      };
      const up = () => {
        bar.removeEventListener('pointermove', move);
        bar.removeEventListener('pointerup', up);
        bar.removeEventListener('pointercancel', up);
        this.preview.style.display = 'none';
        if (zone) {
          win.restoreRect = { x: start.wx, y: start.wy, w: win.w, h: win.h };
          this.setState(win, zone);
          this.applyGeometry(win);
        }
        this.emit();
      };
      bar.addEventListener('pointermove', move);
      bar.addEventListener('pointerup', up);
      bar.addEventListener('pointercancel', up);
    });
    bar.addEventListener('dblclick', (e) => { if (!e.target.closest('button')) this.toggleMax(win); });
  }

  bindResize(win, grip, edge) {
    grip.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || win.state !== 'normal') return;
      e.preventDefault();
      e.stopPropagation();
      this.focus(win);
      const s = { x: e.clientX, y: e.clientY, wx: win.x, wy: win.y, w: win.w, h: win.h };
      try { grip.setPointerCapture(e.pointerId); } catch { /* 合成事件 */ }
      document.body.classList.add('resizing');
      const move = (ev) => {
        const dx = ev.clientX - s.x, dy = ev.clientY - s.y;
        const a = this.area();
        if (edge.includes('e')) win.w = Math.max(win.minW, Math.min(s.w + dx, a.w - s.wx));
        if (edge.includes('s')) win.h = Math.max(win.minH, Math.min(s.h + dy, a.h - s.wy));
        if (edge.includes('w')) {
          const nw = Math.max(win.minW, Math.min(s.w - dx, s.wx + s.w));
          win.x = s.wx + s.w - nw;
          win.w = nw;
        }
        if (edge.includes('n')) {
          const nh = Math.max(win.minH, Math.min(s.h - dy, s.wy + s.h));
          win.y = s.wy + s.h - nh;
          win.h = nh;
        }
        this.applyGeometry(win);
      };
      const up = () => {
        grip.removeEventListener('pointermove', move);
        grip.removeEventListener('pointerup', up);
        grip.removeEventListener('pointercancel', up);
        document.body.classList.remove('resizing');
      };
      grip.addEventListener('pointermove', move);
      grip.addEventListener('pointerup', up);
      grip.addEventListener('pointercancel', up);
    });
  }

  onResize() {
    const a = this.area();
    for (const win of this.order) {
      if (win.state === 'normal') {
        win.w = Math.min(win.w, a.w);
        win.h = Math.min(win.h, a.h);
        win.x = Math.max(0, Math.min(win.x, a.w - win.w));
        win.y = Math.max(0, Math.min(win.y, a.h - 34));
      }
      this.applyGeometry(win);
    }
  }

  async close(win, force = false) {
    if (!this.wins.has(win.id) || win.closing) return;
    if (!force && win.canClose) {
      win.closing = true;
      let ok = false;
      try { ok = await win.canClose(); } finally { win.closing = false; }
      if (!ok || !this.wins.has(win.id)) return;
    }
    this.wins.delete(win.id);
    this.order.splice(this.order.indexOf(win), 1);
    for (const fn of win.closers) { try { fn(); } catch (e) { console.error(e); } }
    win.el.remove();
    if (win.proc) {
      const p = win.proc;
      if (this.os.kernel.procs.get(p.pid) === p) {
        this.os.kernel.procs.delete(p.pid);
        this.os.services.procGone(p);
        this.os.kernel.changed();
      }
    }
    if (this.focused === win) this.focusTop();
    this.emit();
  }

  closeAll() {
    for (const win of [...this.order]) {
      win.canClose = null;
      this.close(win, true);
    }
    this.systems.clear();
    this.projections.clear();
    this.programs.clear();
    this.next = 1;
    this.cascade = 0;
  }

  // ———————————————— 应用 ————————————————
  launch(appId, args = {}) {
    const app = APPS[appId];
    if (!app) return null;
    if (app.single) {
      const found = this.order.find((w) => w.appId === appId && w.kind === 'app');
      if (found) {
        this.restore(found);
        found.instance?.open?.(args);
        return found;
      }
    }
    if (app.reuse) {
      const found = this.order.find((w) => w.appId === appId && w.instance?.matches?.(args));
      if (found) { this.restore(found); return found; }
    }
    const proc = this.os.kernel.newProc({ name: app.name, kind: 'app', state: 'ready', appId });
    proc.memEstimate = app.memory || 6 * 1024 * 1024;
    const win = this.create({
      appId, title: app.name, icon: app.icon, w: app.width, h: app.height, proc, minW: app.minW, minH: app.minH,
      rect: args.rect, className: 'app-' + appId,
    });
    proc.winId = win.id;
    const ctx = {
      os: this.os, wm: this, win, proc, body: win.body, args,
      job: (cost, fn, label) => this.os.kernel.job(proc, cost, fn, label),
      setTitle: (t) => this.setTitle(win, t),
      setDirty: (d) => this.setDirty(win, d),
      onClose: (fn) => win.closers.push(fn),
      onResize: (fn) => win.resizers.push(fn),
      on: (ev, fn) => win.closers.push(this.os.bus.on(ev, fn)),
      dialog: (o) => this.dialog(win, o),
      close: () => this.close(win),
    };
    try {
      win.instance = app.mount(ctx) || {};
      if (win.instance.canClose) win.canClose = () => win.instance.canClose();
    } catch (e) {
      console.error(e);
      win.body.append(h('div', { class: 'app-error', text: '应用启动失败: ' + e.message }));
    }
    if (this.focused === win) win.instance?.focus?.();
    this.emit();
    return win;
  }

  closeByPid(pid) {
    const win = this.order.find((w) => w.proc && w.proc.pid === pid);
    if (win) this.close(win, true);
  }

  // ———————————————— 根程序窗口（程序用 present 提交界面） ————————————————
  programWindow(p, surfaceId) {
    if (this.programs.has(p.pid)) return;
    const node = this.os.nodes.root;
    const win = this.create({ appId: 'program', title: p.name + ' · 程序', icon: 'code', w: 520, h: 380, kind: 'program' });
    this.programs.set(p.pid, win);
    const content = h('div', { class: 'program-surface' });
    win.body.append(content);
    const view = this.os.display.mountSurface(node, surfaceId, content, () => [content.clientWidth, content.clientHeight], win.id);
    win.resizers.push(() => this.os.display.schedule());
    win.closers.push(() => {
      view.destroy();
      this.programs.delete(p.pid);
      this.os.display.apply(node, { op: 'drop', id: surfaceId });
      this.os.kernel.kill(p.pid);
    });
  }

  // ———————————————— 子系统与投送 ————————————————
  minimizeChild(key) {
    const win = this.systems.byKey.get(key);
    if (win) this.minimize(win);
  }

  openProjection(view, pj) {
    const a = this.area();
    const win = this.create({
      appId: 'projection', kind: 'projection', icon: pj.app === 'charts' ? 'charts' : 'player',
      level: 'L' + (pj.path.length + 1) + ' → L1', levelTitle: '第 ' + (pj.path.length + 1) + ' 层的画面投送到根桌面',
      title: '投送 ' + pj.sourceSystem + ' › ' + pj.title, w: Math.round(a.w * 0.56), h: Math.round(a.h * 0.66),
      attrs: { 'data-source-system-id': pj.sourceSystem, 'data-source-window-id': pj.sourceSystem + ':w' + pj.win, 'data-source-app-id': pj.app },
      className: 'projection-win',
    });
    this.projections.set(view, win);
    const source = h('div', { class: 'proj-source' }, icon('cast', 13),
      h('span', { text: '来自 ' + pj.sourceSystem + ' · ' + (pj.app === 'charts' ? '图表工作台' : '场景播放器') }));
    const content = h('div', { class: 'proj-content', 'data-testid': 'projection-content' });
    const veil = h('div', { class: 'veil proj-veil', hidden: '' },
      h('div', { class: 'veil-card' }, h('b', { text: '源系统已暂停 · 内容冻结' }), h('span', { text: '投送控件暂不可用，继续后恢复' })));
    win.body.append(source, h('div', { class: 'proj-stage' }, content, veil));
    const node = this.os.nodes.root;
    const surface = this.os.display.mountSurface(node, view, content, () => [content.clientWidth, content.clientHeight], win.id);
    const detach = this.os.input.attach(content, (ev) => this.os.services.projInput(view, ev));
    win.forwardEl = content;
    const report = () => {
      if (win.state === 'min') return;
      const w = content.clientWidth, ht = content.clientHeight;
      if (w > 0 && ht > 0) this.os.services.projReady(view, w, ht);
      this.os.display.schedule();
    };
    win.resizers.push(report);
    win.veil = veil;
    win.view = view;
    veil.hidden = !pj.paused;
    win.closers.push(() => {
      detach();
      surface.destroy();
      this.projections.delete(view);
      if (this.os.services.projections.has(view)) this.os.services.closeProjection(view, true);
    });
    report();
    this.os.input.focusElement(content);
    this.os.notify('已投送', pj.sourceSystem + ' 的画面显示在本桌面', 'info');
  }

  focusProjection(view) {
    const win = this.projections.get(view);
    if (win) this.restore(win);
  }

  updateProjection(view, pj) {
    const win = this.projections.get(view);
    if (!win) return;
    win.veil.hidden = !pj.paused;
    win.el.setAttribute('data-paused', pj.paused ? 'true' : 'false');
  }

  closeProjectionWindow(view) {
    const win = this.projections.get(view);
    if (!win) return;
    this.close(win, true);
    this.os.notify('投送已结束', '源窗口或源系统已关闭', 'info');
  }

  // ———————————————— 对话框与菜单 ————————————————
  // o = {title, message, input, value, buttons:[{id,label,primary,danger}], body}
  dialog(win, o) {
    return new Promise((resolve) => {
      const host = win ? win.el : document.getElementById('overlay');
      const input = o.input ? h('input', { class: 'field', 'data-testid': 'dialog-input', value: o.value ?? '', placeholder: o.placeholder || '', 'aria-label': o.title }) : null;
      let done = false;
      const finish = (id) => {
        if (done) return;
        done = true;
        back.remove();
        resolve({ button: id, value: input ? input.value : null });
      };
      const buttons = o.buttons || [{ id: 'cancel', label: '取消' }, { id: 'ok', label: '确定', primary: true }];
      const box = h('div', { class: 'dialog', role: 'dialog', 'data-testid': 'dialog', 'aria-label': o.title },
        h('h3', { text: o.title }),
        o.message ? h('p', { text: o.message }) : null,
        o.body || null,
        input,
        h('div', { class: 'dialog-buttons' }, buttons.map((b) => button(b.label, { primary: b.primary, danger: b.danger, testid: 'dialog-' + b.id, onclick: () => finish(b.id) }))));
      const back = h('div', { class: 'dialog-back' + (win ? '' : ' global') }, box);
      back.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Escape') finish('cancel');
        if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') finish((buttons.find((b) => b.primary || b.danger) || buttons[buttons.length - 1]).id);
      });
      back.addEventListener('pointerdown', (e) => e.stopPropagation());
      if (win) win.closers.push(() => finish('cancel'));
      host.append(back);
      const first = input || box.querySelector('.dialog-buttons button:last-child');
      first?.focus();
      input?.select();
    });
  }

  closeMenu() {
    if (this.menuEl) {
      this.menuEl.remove();
      this.menuEl = null;
      window.removeEventListener('pointerdown', this.menuOutside, true);
      window.removeEventListener('keydown', this.menuKey, true);
    }
  }

  menu(x, y, items) {
    this.closeMenu();
    const el = h('div', { class: 'menu', role: 'menu', 'data-testid': 'context-menu' });
    for (const it of items) {
      if (!it) continue;
      if (it.sep) { el.append(h('div', { class: 'menu-sep' })); continue; }
      const b = h('button', {
        class: 'menu-item' + (it.checked ? ' checked' : ''), type: 'button', role: 'menuitem', disabled: it.disabled,
        'data-testid': it.testid || 'menu-item', 'data-value': it.value ?? it.label,
        onclick: () => { this.closeMenu(); it.action?.(); },
      }, h('span', { class: 'menu-icon' }, it.checked ? icon('check', 13) : it.icon ? icon(it.icon, 13) : null), h('span', { text: it.label }),
      it.hint ? h('span', { class: 'menu-hint', text: it.hint }) : null);
      for (const k in it.attrs || {}) b.setAttribute(k, it.attrs[k]);
      el.append(b);
    }
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    document.getElementById('overlay').append(el);
    const r = el.getBoundingClientRect();
    el.style.left = Math.max(2, Math.min(x, window.innerWidth - r.width - 4)) + 'px';
    el.style.top = (y + r.height > window.innerHeight - 4 ? Math.max(2, y - r.height) : y) + 'px';
    this.menuEl = el;
    this.menuOutside = (e) => { if (!el.contains(e.target)) this.closeMenu(); };
    this.menuKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); this.closeMenu(); } };
    window.addEventListener('pointerdown', this.menuOutside, true);
    window.addEventListener('keydown', this.menuKey, true);
    return el;
  }
}

export { clear };
