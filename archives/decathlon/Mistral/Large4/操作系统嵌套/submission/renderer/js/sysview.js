/* sysview.js —— 子系统桌面渲染。
 * 子系统桌面完整渲染在父系统的系统窗口内：宿主只做"显示设备"和原始事件转发，
 * 窗口次序、焦点、命中、控件内容全部来自内核程序（wm.mos）提交的数据。 */
(function () {
  'use strict';

  // 把程序提交的视图树渲染为 DOM
  function renderView(node, sys, winId) {
    if (node == null) return document.createElement('div');
    if (typeof node === 'string') return document.createTextNode(node);
    const tag = node.tag || 'div';
    let el;
    if (tag === 'gl') {
      el = document.createElement('canvas');
      el.className = 'gl3d';
      el.dataset.testid = node.testid || 'player-view';
    } else if (tag === 'canvas2d') {
      el = document.createElement('canvas');
      el.width = node.w || 520; el.height = node.h || 300;
      el.style.width = '100%'; el.style.height = 'auto';
      el.dataset.testid = node.testid || 'chart-canvas';
      paintCanvas(el, node.ops || []);
    } else if (tag === 'input') {
      el = document.createElement('input');
      el.type = 'text';
      el.value = node.value != null ? String(node.value) : '';
      if (node.ph) el.placeholder = node.ph;
    } else if (tag === 'textarea') {
      el = document.createElement('textarea');
      el.value = node.text || '';
    } else {
      el = document.createElement(tag === 'btn' ? 'button' : tag);
      if (node.text != null) el.textContent = String(node.text);
    }
    if (node.cls) el.className = node.cls;
    if (node.style) el.setAttribute('style', node.style);
    if (node.testid) el.dataset.testid = node.testid;
    for (const k of Object.keys(node)) {
      if (['tag', 'cls', 'style', 'text', 'children', 'testid', 'value', 'ph', 'ops', 'w', 'h', 'type', 'min', 'max', 'step'].includes(k)) continue;
      const v = node[k];
      if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
        el.dataset[k.toLowerCase()] = String(v);
      }
    }
    if (node.disabled) el.disabled = true;
    // 事件
    if (sys) {
      el.addEventListener('click', (e) => { e.stopPropagation(); sysInput(sys, winId, { kind: 'click', id: node.testid, testid: node.testid, filepath: node.filepath, name: node.text, pid: node.pid, target: node.target, value: el.value }); });
      el.addEventListener('dblclick', (e) => { e.stopPropagation(); sysInput(sys, winId, { kind: 'dblclick', id: node.testid, testid: node.testid, filepath: node.filepath, name: node.text }); });
      el.addEventListener('change', (e) => { e.stopPropagation(); sysInput(sys, winId, { kind: 'change', id: node.testid, testid: node.testid, value: el.value }); });
      el.addEventListener('input', (e) => { sysInput(sys, winId, { kind: 'change', id: node.testid, testid: node.testid, value: el.value }); });
    }
    if (node.children) for (const c of node.children) el.appendChild(renderView(c, sys, winId));
    return el;
  }

  function paintCanvas(cv, ops) {
    const ctx = cv.getContext('2d');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (cv.width !== (cv._w || 0)) { /* keep */ }
    ctx.clearRect(0, 0, cv.width, cv.height);
    for (const o of ops) {
      if (o.t === 'rect') { ctx.fillStyle = o.fill || '#fff'; ctx.fillRect(o.x, o.y, o.w, o.h); }
      else if (o.t === 'text') { ctx.fillStyle = o.fill || '#fff'; ctx.font = (o.size || 12) + 'px sans-serif'; ctx.fillText(String(o.text), o.x, o.y); }
      else if (o.t === 'line') { ctx.strokeStyle = o.stroke || '#fff'; ctx.lineWidth = o.w || 1; ctx.beginPath(); ctx.moveTo(o.x1, o.y1); ctx.lineTo(o.x2, o.y2); ctx.stroke(); }
      else if (o.t === 'circle') { ctx.fillStyle = o.fill || '#fff'; ctx.beginPath(); ctx.arc(o.x, o.y, o.r, 0, 7); ctx.fill(); }
    }
  }

  function sysInput(sys, winId, ev) {
    window.World.deliver(sys.id, Object.assign({ type: 'input' }, ev, { winid: winId || '' }));
  }

  // 渲染一个子系统桌面到容器
  class SysView {
    constructor(world, sys, container) {
      this.world = world;
      this.sys = sys;
      this.el = container;
      container.classList.add('sysview');
      container.dataset.systemId = sys.id;
      container.dataset.testid = 'os-desktop';
      this.sysbar = document.createElement('div');
      this.sysbar.className = 'sysbar';
      container.appendChild(this.sysbar);
      this.desk = document.createElement('div');
      this.desk.style.cssText = 'position:absolute;left:0;right:0;bottom:0;overflow:hidden';
      this.desk.style.top = '26px';
      this.desk.dataset.testid = 'os-desktop-area';
      container.appendChild(this.desk);
      this.winLayer = document.createElement('div');
      this.winLayer.style.cssText = 'position:absolute;inset:0';
      this.desk.appendChild(this.winLayer);
      this.overlay = document.createElement('div');
      this.overlay.style.cssText = 'position:absolute;inset:0;pointer-events:none';
      this.desk.appendChild(this.overlay);
      this.glScenes = {}; // winId -> GLScene
      this.boundPaint = () => this.paint();
      this.boundPaint3d = (sid, key) => { if (sid === sys.id) this.paint3d(key); };
      world.on('paint', this.boundPaint);
      world.on('paint3d', this.boundPaint3d);
      this._drag = null;
      this._attachInput();
      this.paint();
    }
    destroy() {
      this.world.off && this.world.off('paint', this.boundPaint);
    }
    // 顶部系统管理条
    paintSysbar() {
      const sys = this.sys, world = this.world;
      this.sysbar.innerHTML = '';
      const chip = (t) => { const s = document.createElement('span'); s.className = 'chip'; s.textContent = t; return s; };
      this.sysbar.appendChild(chip(sys.name + (sys.isRoot ? ' (outer)' : '') + ' · ' + (sys.state === 'paused' ? '已暂停' : sys.state === 'error' ? '内核错误' : '运行中') + ' · t=' + sys.clock.toFixed(2) + 's'));
      const mk = (label, testid, targetId, fn) => {
        const b = document.createElement('button');
        b.className = 'btn'; b.style.height = '20px'; b.style.fontSize = '11px'; b.textContent = label;
        b.dataset.testid = testid;
        if (targetId) b.dataset.targetSystemId = targetId;
        b.addEventListener('click', (e) => { e.stopPropagation(); fn(); });
        this.sysbar.appendChild(b);
      };
      mk('新建子系统', 'system-new', sys.id, () => world.createSubsystem(sys, world.kernelTemplate, world.seedFiles()));
      for (const c of sys.children) {
        this.sysbar.appendChild(chip(c.name));
        mk('暂停', 'system-pause', c.id, () => world.pause(c));
        mk('继续', 'system-resume', c.id, () => world.resume(c));
        mk('单步', 'system-step', c.id, () => world.stepSystem(c));
        mk('重启', 'system-restart', c.id, () => world.restartSystem(c));
        mk('快照', 'system-snapshot', c.id, () => world.createSnapshot(c, 'snap-' + Date.now() % 100000));
        mk('关闭', 'system-close', c.id, () => { if (confirm('关闭 ' + c.name + ' 将停止整棵子树，是否继续？')) world.closeSystem(c); });
        const ko = document.createElement('button');
        ko.className = 'btn'; ko.style.height = '20px'; ko.style.fontSize = '11px'; ko.textContent = '内核源';
        ko.dataset.testid = 'kernel-open'; ko.dataset.targetSystemId = c.id;
        ko.addEventListener('click', (e) => { e.stopPropagation(); window.UI.openKernelSource(c); });
        this.sysbar.appendChild(ko);
      }
      if (sys.kernelError) {
        const e = document.createElement('span');
        e.dataset.testid = 'kernel-error';
        e.style.cssText = 'color:#ff8080;font-size:11px';
        e.textContent = '内核错误: ' + sys.kernelError;
        this.sysbar.appendChild(e);
      }
    }
    paint() {
      this.paintSysbar();
      const sys = this.sys;
      // 桌面覆盖层（图标/开始菜单/任务栏）
      const deskOps = sys.display.ops['desktop'];
      this.overlay.innerHTML = '';
      this.overlay.style.pointerEvents = 'none';
      if (deskOps) {
        const el = renderView(deskOps, sys, '');
        el.style.cssText = 'position:absolute;inset:0;pointer-events:none';
        // 覆盖层需要接收事件：打开 pointer-events 并逐个转发
        el.style.pointerEvents = 'auto';
        this.overlay.appendChild(el);
      }
      // 窗口
      const wins = (sys.display.ops['wins'] && sys.display.ops['wins'].list) || [];
      const area = this.desk.getBoundingClientRect();
      // 复用已有窗口 DOM（保住 WebGL canvas），移除已关闭的
      this.winEls = this.winEls || {};
      const alive = new Set(wins.filter(w => w.state !== 'min').map(w => w.id));
      for (const k of Object.keys(this.winEls)) {
        if (!alive.has(k)) { this.winEls[k].remove(); delete this.winEls[k]; delete this.glScenes[k]; }
      }
      const sorted = [...wins].sort((a, b) => a.z - b.z);
      for (const w of sorted) {
        if (w.state === 'min') continue;
        let we = this.winEls[w.id];
        const has3dNow = !!(sys.display.scene['win:' + w.id] || sys.display.scene['res:' + w.id]);
        if (we && has3dNow && !this.glScenes[w.id]) { we.remove(); delete this.winEls[w.id]; we = null; }
        if (we) {
          const maxed = w.state === 'max';
          we.style.left = (maxed ? 0 : w.x) + 'px';
          we.style.top = (maxed ? 0 : w.y) + 'px';
          we.style.width = (maxed ? area.width : w.w) + 'px';
          we.style.height = (maxed ? area.height : w.h) + 'px';
          we.style.zIndex = w.z;
          we.classList.toggle('focused', !!w.focused);
          // 刷新 3D 内容
          if (this.glScenes[w.id]) {
            const frame = sys.display.scene['win:' + w.id];
            if (frame) this.glScenes[w.id].renderFrame(frame);
          }
          continue;
        }
        we = document.createElement('div');
        this.winEls[w.id] = we;
        we.className = 'app-window' + (w.focused ? ' focused' : '');
        we.dataset.testid = 'app-window';
        we.dataset.windowId = w.id;
        we.dataset.appId = w.app;
        we.dataset.systemId = sys.id;
        const maxed = w.state === 'max';
        const wx = maxed ? 0 : w.x, wy = maxed ? 0 : w.y;
        const ww = maxed ? area.width : w.w, wh = maxed ? area.height - 0 : w.h;
        we.style.cssText += `;position:absolute;left:${wx}px;top:${wy}px;width:${ww}px;height:${wh}px;z-index:${w.z}`;
        // 标题栏
        const tb = document.createElement('div');
        tb.className = 'window-titlebar';
        tb.dataset.testid = 'window-titlebar';
        tb.innerHTML = `<span class="wicon">${w.app.includes('player') ? '🎬' : w.app.includes('charts') ? '📊' : '▦'}</span><span class="wtitle"></span>`;
        tb.querySelector('.wtitle').textContent = w.title;
        const btns = document.createElement('div'); btns.className = 'win-btns';
        const mkb = (t, testid, fn) => { const b = document.createElement('button'); b.className = 'win-btn'; b.textContent = t; b.dataset.testid = testid; b.addEventListener('click', (e) => { e.stopPropagation(); fn(); }); btns.appendChild(b); };
        mkb('—', 'window-minimize', () => sysInput(sys, '', { kind: 'win-btn', winid: w.id, btn: 'min' }));
        mkb('▢', 'window-maximize', () => sysInput(sys, '', { kind: 'win-btn', winid: w.id, btn: w.state === 'max' ? 'restore' : 'max', area: { x: 0, y: 0, w: area.width, h: area.height } }));
        mkb('✕', 'window-close', () => sysInput(sys, '', { kind: 'win-btn', winid: w.id, btn: 'close' }));
        tb.appendChild(btns);
        tb.addEventListener('dblclick', (e) => { e.stopPropagation(); sysInput(sys, '', { kind: 'win-btn', winid: w.id, btn: w.state === 'max' ? 'restore' : 'max', area: { x: 0, y: 0, w: area.width, h: area.height } }); });
        we.appendChild(tb);
        // 内容
        const body = document.createElement('div');
        body.className = 'window-body';
        const has3d = sys.display.scene['win:' + w.id] || sys.display.scene['res:' + w.id];
        if (has3d) {
          // 先渲染应用提交的视图树（含工具栏），把其中的 gl 节点替换为 WebGL canvas
          const ops = sys.display.ops['win:' + w.id] || { tag: 'div', cls: 'player', children: [ { tag: 'gl', testid: 'player-view' } ] };
          body.appendChild(renderView(ops, sys, w.id));
          let cv = body.querySelector('canvas.gl3d');
          if (!cv) {
            cv = document.createElement('canvas');
            cv.className = 'gl3d';
            cv.dataset.testid = 'player-view';
            cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%';
            body.appendChild(cv);
          }
          let gs = this.glScenes[w.id];
          if (!gs || gs.canvas !== cv) { gs = new GLScene(cv); this.glScenes[w.id] = gs; }
          const res = sys.display.scene['res:' + w.id];
          if (res && !gs.resource) gs.loadResource(res);
          const frame = sys.display.scene['win:' + w.id];
          if (frame) gs.renderFrame(frame);
        } else {
          const ops = sys.display.ops['win:' + w.id];
          if (ops) body.appendChild(renderView(ops, sys, w.id));
          else body.innerHTML = '<div style="color:#667;padding:8px;font-size:12px">（窗口内容加载中…）</div>';
        }
        // 内容输入转发
        body.addEventListener('pointerdown', (e) => { e.stopPropagation(); sysInput(sys, w.id, { kind: 'content', winid: w.id, ev: { kind: 'pointer', x: e.offsetX, y: e.offsetY, btn: e.button } }); sysInput(sys, '', { kind: 'win-down', winid: w.id }); });
        body.addEventListener('wheel', (e) => { e.stopPropagation(); sysInput(sys, w.id, { kind: 'content', winid: w.id, ev: { kind: 'wheel', d: e.deltaY / 100 } }); }, { passive: true });
        we.appendChild(body);
        // 标题栏拖动（宿主把原始指针事件转发给 wm，由 wm 决定拖动）
        tb.addEventListener('pointerdown', (e) => {
          e.stopPropagation();
          const rect = this.desk.getBoundingClientRect();
          this._drag = { win: w.id, startX: e.clientX, startY: e.clientY, x: e.clientX - rect.left, y: e.clientY - rect.top };
          sysInput(sys, '', { kind: 'tb-down', winid: w.id, x: this._drag.x, y: this._drag.y });
          const mv = (ev) => {
            const r = this.desk.getBoundingClientRect();
            sysInput(sys, '', { kind: 'tb-move', winid: w.id, x: ev.clientX - r.left, y: ev.clientY - r.top });
            // 贴靠检测
            if (ev.clientX - r.left < 6) this._snapSide = 'left';
            else if (ev.clientX - r.left > r.width - 6) this._snapSide = 'right';
            else this._snapSide = null;
          };
          const up = (ev) => {
            window.removeEventListener('pointermove', mv);
            window.removeEventListener('pointerup', up);
            sysInput(sys, '', { kind: 'tb-up', winid: w.id });
            if (this._snapSide) {
              sysInput(sys, '', { kind: 'snap', winid: w.id, side: this._snapSide, area: { x: 0, y: 0, w: r.width, h: r.height } });
              this._snapSide = null;
            }
          };
          window.addEventListener('pointermove', mv);
          window.addEventListener('pointerup', up);
        });
        // 缩放手柄
        const rz = document.createElement('div');
        rz.className = 'window-resize';
        rz.dataset.testid = 'window-resize';
        rz.addEventListener('pointerdown', (e) => {
          e.stopPropagation(); e.preventDefault();
          const sx = e.clientX, sy = e.clientY;
          const mv = (ev) => sysInput(sys, '', { kind: 'resize', winid: w.id, dx: ev.clientX - sx + (mv._lx || 0) - (mv._lx = ev.clientX - sx), dy: 0 });
          // 简化：用累计位移
          let lx = sx, ly = sy;
          const mv2 = (ev) => { sysInput(sys, '', { kind: 'resize', winid: w.id, dx: ev.clientX - lx, dy: ev.clientY - ly }); lx = ev.clientX; ly = ev.clientY; };
          const up = () => { window.removeEventListener('pointermove', mv2); window.removeEventListener('pointerup', up); };
          window.addEventListener('pointermove', mv2);
          window.addEventListener('pointerup', up);
        });
        we.appendChild(rz);
        this.winLayer.appendChild(we);
      }
    }
    paint3d(key) {
      // key 形如 win:w3 / res:w3
      const m = /^win:(.+)$/.exec(key);
      if (m && this.glScenes[m[1]]) {
        const frame = this.sys.display.scene[key];
        if (frame) this.glScenes[m[1]].renderFrame(frame);
      }
      if (/^res:/.test(key)) {
        const w = key.slice(4);
        if (this.glScenes[w]) {
          const res = this.sys.display.scene[key];
          if (res) this.glScenes[w].loadResource(res);
        }
      }
    }
    _attachInput() {
      const sys = this.sys;
      this.desk.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        window.UI.showContextMenu(sys, e.clientX, e.clientY, this.desk);
      });
      this.desk.addEventListener('pointerdown', (e) => {
        const r = this.desk.getBoundingClientRect();
        sysInput(sys, '', { kind: 'desk-down', x: e.clientX - r.left, y: e.clientY - r.top, btn: e.button });
      });
      this.desk.addEventListener('dblclick', (e) => {
        const r = this.desk.getBoundingClientRect();
        const t = e.target.closest('[data-testid="desktop-icon"]');
        if (t) sysInput(sys, '', { kind: 'icondbl', iconid: t.dataset.iconid, arg: t.dataset.filepath });
        else sysInput(sys, '', { kind: 'deskdbl', x: e.clientX - r.left, y: e.clientY - r.top });
      });
      this.desk.addEventListener('click', (e) => {
        const t = e.target.closest('[data-testid="desktop-icon"]');
        if (t) sysInput(sys, '', { kind: 'iconclick', iconid: t.dataset.iconid });
        else if (e.target.closest('[data-testid="start-toggle"]')) sysInput(sys, '', { kind: 'start' });
        else if (e.target.closest('[data-testid^="launch-"]')) sysInput(sys, '', { kind: 'startlaunch', iconid: e.target.closest('[data-testid^="launch-"]').dataset.testid.slice(7) });
        else if (e.target.closest('[data-testid="taskbar-item"]')) sysInput(sys, '', { kind: 'taskbar', winid: e.target.closest('[data-testid="taskbar-item"]').dataset.winid });
        else if (e.target.closest('[data-testid="system-pause"]')) { const b = e.target.closest('[data-testid]'); sysInput(sys, '', { kind: 'syscmd', cmd: 'pause', target: b.dataset.target, winid: b.dataset.winid || '' }); }
        else if (e.target.closest('[data-testid="system-resume"]')) { const b = e.target.closest('[data-testid]'); sysInput(sys, '', { kind: 'syscmd', cmd: 'resume', target: b.dataset.target, winid: b.dataset.winid || '' }); }
        else if (e.target.closest('[data-testid="system-step"]')) { const b = e.target.closest('[data-testid]'); sysInput(sys, '', { kind: 'syscmd', cmd: 'step', target: b.dataset.target, winid: b.dataset.winid || '' }); }
        else if (e.target.closest('[data-testid="system-restart"]')) { const b = e.target.closest('[data-testid]'); sysInput(sys, '', { kind: 'syscmd', cmd: 'restart', target: b.dataset.target, winid: b.dataset.winid || '' }); }
        else if (e.target.closest('[data-testid="system-snap"]')) { const b = e.target.closest('[data-testid]'); sysInput(sys, '', { kind: 'syscmd', cmd: 'snapshot', target: b.dataset.target, value: 'snap', winid: b.dataset.winid || '' }); }
        else if (e.target.closest('[data-testid="system-close"]')) { const b = e.target.closest('[data-testid]'); sysInput(sys, '', { kind: 'syscmd', cmd: 'close', target: b.dataset.target, winid: b.dataset.winid || '' }); }
        else if (e.target.closest('[data-testid="system-new"]')) sysInput(sys, '', { kind: 'syscmd', cmd: 'new' });
        else sysInput(sys, '', { kind: 'desk-click', x: e.clientX, y: e.clientY });
      });
    }
  }

  window.SysView = { renderView, paintCanvas, SysView, sysInput };
})();
