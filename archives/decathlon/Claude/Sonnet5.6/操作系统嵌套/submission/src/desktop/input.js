// 输入路由：把指针与键盘事件转给子系统或投送视图；管理跨系统拖放。

const base = { button: 0, buttons: 0, count: 1, dy: 0, shift: false, ctrl: false, alt: false, key: '', code: '', text: '', dnd: null };

const mods = (e) => ({ shift: e.shiftKey, ctrl: e.ctrlKey || e.metaKey, alt: e.altKey });

export class InputRouter {
  constructor(os) {
    this.os = os;
    this.targets = new Map(); // 元素 → { send }
    this.drag = null;
    this.lastDown = { t: 0, x: 0, y: 0, count: 0, el: null };
    this.ta = document.createElement('textarea');
    this.ta.className = 'ime-sink';
    this.ta.setAttribute('aria-label', '键盘输入');
    this.ta.setAttribute('autocomplete', 'off');
    this.ta.spellcheck = false;
    document.body.append(this.ta);
    this.focused = null;
    this.bindKeyboard();
    this.pointerHeld = false;
    this.lastUp = null;
    window.addEventListener('pointerdown', () => { this.pointerHeld = true; }, true);
    window.addEventListener('pointerup', (e) => { this.pointerHeld = false; this.lastUp = { clientX: e.clientX, clientY: e.clientY, t: performance.now() }; }, true);
    window.addEventListener('pointermove', (e) => this.dragMove(e), true);
    window.addEventListener('pointerup', (e) => this.dragEnd(e), true);
    window.addEventListener('keydown', (e) => { if (this.drag && e.key === 'Escape') this.cancelDrag(); }, true);
  }

  reset() {
    this.cancelDrag();
    this.blur();
  }

  // 注册一个转发区域。send(ev) 中的坐标相对该元素
  attach(el, send) {
    const target = { el, send };
    this.targets.set(el, target);
    el.classList.add('forward');
    const pos = (e) => {
      const r = el.getBoundingClientRect();
      return { x: Math.round(e.clientX - r.left), y: Math.round(e.clientY - r.top) };
    };
    const emit = (kind, e, extra) => send({ ...base, kind, ...pos(e), ...mods(e), button: Math.max(0, e.button), buttons: e.buttons, ...extra });
    el.addEventListener('pointerdown', (e) => {
      if (this.drag) return;
      e.preventDefault();
      const now = performance.now();
      const last = this.lastDown;
      const same = last.el === el && now - last.t < 420 && Math.abs(e.clientX - last.x) < 5 && Math.abs(e.clientY - last.y) < 5 && e.button === 0;
      this.lastDown = { t: now, x: e.clientX, y: e.clientY, count: same ? last.count + 1 : 1, el };
      this.focus(target, e.clientX, e.clientY);
      try { el.setPointerCapture(e.pointerId); } catch { /* 合成事件没有活动指针 */ }
      emit('down', e, { count: this.lastDown.count });
    });
    el.addEventListener('pointermove', (e) => { if (!this.drag) emit('move', e); });
    el.addEventListener('pointerup', (e) => { if (!this.drag) emit('up', e, { count: this.lastDown.count }); });
    el.addEventListener('wheel', (e) => {
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 32 : 1;
      emit('wheel', e, { dy: e.deltaY * unit, button: 0 });
    }, { passive: false });
    el.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); });
    return () => {
      this.targets.delete(el);
      if (this.focused === target) this.blur();
    };
  }

  focus(target, x, y) {
    this.focused = target;
    // 输入法候选框跟随最后一次点击位置
    this.ta.style.left = Math.max(0, Math.min(window.innerWidth - 4, x)) + 'px';
    this.ta.style.top = Math.max(0, Math.min(window.innerHeight - 4, y + 12)) + 'px';
    this.ta.focus({ preventScroll: true });
  }

  // 窗口切换时，让键盘跟随到指定的转发区域
  focusElement(el) {
    const t = this.targets.get(el);
    if (!t) return;
    const r = el.getBoundingClientRect();
    this.focus(t, r.left + 20, r.top + 20);
  }

  blur() {
    this.focused = null;
    if (document.activeElement === this.ta) this.ta.blur();
    this.ta.value = '';
  }

  bindKeyboard() {
    const ta = this.ta;
    let composing = false;
    const send = (ev) => { if (this.focused) this.focused.send({ ...base, ...ev }); };
    const text = (s) => { if (s) send({ kind: 'text', text: s }); };
    ta.addEventListener('compositionstart', () => { composing = true; ta.classList.add('composing'); });
    ta.addEventListener('compositionend', (e) => {
      composing = false;
      ta.classList.remove('composing');
      text(e.data);
      ta.value = '';
    });
    ta.addEventListener('input', (e) => {
      if (composing || e.isComposing) return;
      text(ta.value);
      ta.value = '';
    });
    ta.addEventListener('keydown', (e) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'F5' || (e.altKey && e.key === 'F4')) return;
      const printable = e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey;
      if (!printable) e.preventDefault();
      e.stopPropagation();
      send({ kind: 'keydown', key: e.key, code: e.code, ...mods(e) });
    });
    ta.addEventListener('paste', (e) => {
      // Ctrl+V 由目标系统读取系统剪贴板处理
      e.preventDefault();
    });
    ta.addEventListener('blur', () => { this.focused = null; });
  }

  // ———————————————— 拖放 ————————————————
  // files: [{name, content}]；sourceName 为来源系统名
  startFileDrag(files, sourceName) {
    this.cancelDrag();
    if (!files.length) return;
    const ghost = document.createElement('div');
    ghost.className = 'drag-ghost';
    ghost.setAttribute('data-testid', 'drag-ghost');
    const what = document.createElement('div');
    what.className = 'drag-what';
    what.textContent = files.length === 1 ? files[0].name : files.length + ' 个文件';
    const from = document.createElement('div');
    from.className = 'drag-from';
    from.textContent = '来自 ' + sourceName;
    const to = document.createElement('div');
    to.className = 'drag-to';
    to.setAttribute('data-testid', 'drag-target');
    ghost.append(what, from, to);
    document.body.append(ghost);
    ghost.style.left = '-999px';
    this.drag = { files, ghost, to, zone: null };
    document.body.classList.add('dragging');
    // 很快的拖动：子系统发出拖放请求时指针可能已经松开，按松开位置完成
    if (!this.pointerHeld && this.lastUp && performance.now() - this.lastUp.t < 800) {
      const up = this.lastUp;
      this.dragMove(up);
      setTimeout(() => this.dragEnd(up), 250);
    } else if (this.lastPointer) this.dragMove(this.lastPointer);
  }

  dragTarget(text, ok) {
    if (!this.drag) return;
    this.drag.to.textContent = (ok ? '复制到 ' : '') + text;
    this.drag.to.classList.toggle('bad', !ok);
  }

  // 找到指针下的放置区域：子系统内容区，或根系统里登记了 __drop 的元素
  zoneAt(x, y) {
    let el = document.elementFromPoint(x, y);
    while (el) {
      const t = this.targets.get(el);
      if (t) return { forward: t };
      if (el.__drop) return { drop: el.__drop, el };
      el = el.parentElement;
    }
    return null;
  }

  dispatchDrag(kind, e) {
    const d = this.drag;
    const zone = this.zoneAt(e.clientX, e.clientY);
    if (d.zone && d.zone.drop && d.zone.drop !== zone?.drop) d.zone.drop.leave?.();
    d.zone = zone;
    if (zone?.forward) {
      const r = zone.forward.el.getBoundingClientRect();
      zone.forward.send({ ...base, kind, x: Math.round(e.clientX - r.left), y: Math.round(e.clientY - r.top), buttons: kind === 'up' ? 0 : 1, dnd: { files: d.files } });
    } else if (zone?.drop) {
      const label = zone.drop.over(d.files, e);
      this.dragTarget(label ?? '此处不能放置', label !== null && label !== undefined);
      if (kind === 'up' && label !== null && label !== undefined) zone.drop.drop(d.files, e);
    } else {
      this.dragTarget('此处不能放置', false);
    }
  }

  dragMove(e) {
    this.lastPointer = { clientX: e.clientX, clientY: e.clientY };
    const d = this.drag;
    if (!d) return;
    d.ghost.style.left = e.clientX + 14 + 'px';
    d.ghost.style.top = e.clientY + 10 + 'px';
    this.dispatchDrag('move', e);
  }

  dragEnd(e) {
    if (!this.drag) return;
    this.dispatchDrag('up', e);
    this.cancelDrag();
  }

  cancelDrag() {
    const d = this.drag;
    if (!d) return;
    d.zone?.drop?.leave?.();
    d.ghost.remove();
    this.drag = null;
    document.body.classList.remove('dragging');
  }
}
