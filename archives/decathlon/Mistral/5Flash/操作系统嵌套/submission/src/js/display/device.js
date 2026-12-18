/* Nested OS — 显示设备：接收程序提交的二维图形与三维场景数据并绘制
 * 边界：宿主按提交内容绘制，不推进场景状态；相同提交得到相同画面。
 */
(function () {
'use strict';
const Host = window.Host;
const Nexus = window.Nexus;

function s(v) { return (v && typeof v === 'object' && v.$t === 'sym') ? v.v : v; }
function n(v, def) { const x = Number(v); return isFinite(x) ? x : (def || 0); }

const DisplayDevice = Host.DisplayDevice = {
  frames: {},      // carrierId -> {cmds, dirty}
  viewFrames: {},  // viewId -> {cmds, dirty, proj}
  scenes: {},      // carrierId -> {sceneId -> {resource, state, views:{viewId->cam}, dirty}}
  _threeHooked: false,

  submitDraw(carrier, target, cmds) {
    const t = s(target);
    if (t === 'frame' || (target && target.$t === 'sym' && target.v === 'frame')) {
      this.frames[carrier.id] = { cmds: cmds || [], dirty: true };
      return;
    }
    // 视图投送：target = {view: viewId}
    let viewId = null;
    if (target && typeof target === 'object' && target.$t === 'dict') {
      viewId = Nexus.dictGet(target, 'view');
    } else if (target && typeof target === 'object' && target.view) {
      viewId = target.view;
    }
    if (viewId) {
      this.viewFrames[viewId] = { cmds: cmds || [], dirty: true };
      this.markViewDirty(viewId);
    }
  },

  submitScene(carrier, cmd) {
    // cmd: (list 'load sceneId resource) | (list 'state sceneId stateData) | (list 'view sceneId viewId camData) | (list 'delete sceneId)
    if (!Array.isArray(cmd) || cmd.length < 2) return;
    const action = s(cmd[0]);
    const sceneId = String(s(cmd[1]));
    if (!this.scenes[carrier.id]) this.scenes[carrier.id] = {};
    const book = this.scenes[carrier.id];
    if (action === 'load') {
      book[sceneId] = { resource: cmd[2], state: null, views: {}, dirty: true, carrierId: carrier.id };
      if (this._threeHooked && Host.Display3D) Host.Display3D.onSceneLoad(carrier.id, sceneId, cmd[2]);
    } else if (action === 'state') {
      if (!book[sceneId]) book[sceneId] = { resource: null, state: null, views: {}, dirty: true, carrierId: carrier.id };
      book[sceneId].state = cmd[2];
      book[sceneId].dirty = true;
      if (this._threeHooked && Host.Display3D) Host.Display3D.onSceneState(carrier.id, sceneId, cmd[2]);
    } else if (action === 'view') {
      const viewId = String(s(cmd[2]));
      if (!book[sceneId]) book[sceneId] = { resource: null, state: null, views: {}, dirty: true, carrierId: carrier.id };
      book[sceneId].views[viewId] = cmd[3];
      book[sceneId].dirty = true;
      if (this._threeHooked && Host.Display3D) Host.Display3D.onSceneView(carrier.id, sceneId, viewId, cmd[3]);
    } else if (action === 'delete') {
      delete book[sceneId];
      if (this._threeHooked && Host.Display3D) Host.Display3D.onSceneDelete(carrier.id, sceneId);
    }
    this.markDirty(carrier.id);
  },

  markDirty(carrierId) {
    if (this.frames[carrierId]) this.frames[carrierId].dirty = true;
    const c = Host.Carriers.get(carrierId);
    if (c) this._renderCarrier(c);
  },
  markViewDirty(viewId) {
    const vf = this.viewFrames[viewId];
    if (vf) vf.dirty = true;
    this._renderView(viewId);
  },
  removeView(viewId) {
    delete this.viewFrames[viewId];
  },

  renderDirty() {
    for (const c of Host.Carriers.carriers) {
      const f = this.frames[c.id];
      if (f && f.dirty) this._renderCarrier(c);
    }
    for (const viewId of Object.keys(this.viewFrames)) {
      const vf = this.viewFrames[viewId];
      if (vf && vf.dirty) this._renderView(viewId);
    }
  },

  _renderCarrier(c) {
    const f = this.frames[c.id];
    if (!f || !c.ctx) return;
    f.dirty = false;
    const ctx = c.ctx;
    const w = c.desktopW || c.canvas.width, h = c.desktopH || c.canvas.height;
    ctx.save();
    ctx.clearRect(0, 0, w, h);
    try {
      this._execCommands(ctx, f.cmds, w, h, c.id);
    } catch (e) {
      console.error('draw error', e);
    }
    ctx.restore();
  },

  _renderView(viewId) {
    const vf = this.viewFrames[viewId];
    if (!vf) return;
    const proj = Host.Carriers._findProjection(viewId);
    if (!proj || !proj.ctx) return;
    vf.dirty = false;
    const ctx = proj.ctx;
    const w = proj.width, h = proj.height;
    ctx.save();
    ctx.clearRect(0, 0, w, h);
    try {
      this._execCommands(ctx, vf.cmds, w, h, null, viewId);
    } catch (e) {
      console.error('view draw error', e);
    }
    ctx.restore();
  },

  _execCommands(ctx, cmds, w, h, carrierId, viewId) {
    if (!Array.isArray(cmds)) return;
    for (const cmd of cmds) {
      if (!Array.isArray(cmd) || cmd.length === 0) continue;
      const op = s(cmd[0]);
      switch (op) {
        case 'rect': {
          const x = n(cmd[1]), y = n(cmd[2]), rw = n(cmd[3]), rh = n(cmd[4]);
          const fill = cmd[5] ? String(s(cmd[5])) : null;
          const stroke = cmd[6] ? String(s(cmd[6])) : null;
          const lw = n(cmd[7], 1);
          const radius = n(cmd[8], 0);
          ctx.beginPath();
          if (radius > 0) {
            const r = Math.min(radius, rw / 2, rh / 2);
            ctx.moveTo(x + r, y);
            ctx.arcTo(x + rw, y, x + rw, y + rh, r);
            ctx.arcTo(x + rw, y + rh, x, y + rh, r);
            ctx.arcTo(x, y + rh, x, y, r);
            ctx.arcTo(x, y, x + rw, y, r);
            ctx.closePath();
          } else {
            ctx.rect(x, y, rw, rh);
          }
          if (fill) { ctx.fillStyle = fill; ctx.fill(); }
          if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
          break;
        }
        case 'text': {
          const x = n(cmd[1]), y = n(cmd[2]);
          const str = String(s(cmd[3]) === undefined ? '' : s(cmd[3]));
          const color = cmd[4] ? String(s(cmd[4])) : '#e8edf5';
          const size = n(cmd[5], 12);
          const align = cmd[6] ? String(s(cmd[6])) : 'left';
          const weight = cmd[7] ? String(s(cmd[7])) : 'normal';
          ctx.font = weight + ' ' + size + 'px "Microsoft YaHei UI","Microsoft YaHei",sans-serif';
          ctx.fillStyle = color;
          ctx.textAlign = align;
          ctx.textBaseline = 'alphabetic';
          ctx.fillText(str, x, y);
          break;
        }
        case 'line': {
          ctx.beginPath();
          ctx.moveTo(n(cmd[1]), n(cmd[2]));
          ctx.lineTo(n(cmd[3]), n(cmd[4]));
          ctx.strokeStyle = cmd[5] ? String(s(cmd[5])) : '#888';
          ctx.lineWidth = n(cmd[6], 1);
          ctx.stroke();
          break;
        }
        case 'circle': {
          ctx.beginPath();
          ctx.arc(n(cmd[1]), n(cmd[2]), Math.max(0, n(cmd[3])), 0, Math.PI * 2);
          if (cmd[4]) { ctx.fillStyle = String(s(cmd[4])); ctx.fill(); }
          if (cmd[5]) { ctx.strokeStyle = String(s(cmd[5])); ctx.lineWidth = n(cmd[6], 1); ctx.stroke(); }
          break;
        }
        case 'poly': {
          const pts = cmd[1];
          if (!Array.isArray(pts) || pts.length < 2) break;
          ctx.beginPath();
          for (let i = 0; i < pts.length; i++) {
            const p = pts[i];
            if (!Array.isArray(p) || p.length < 2) continue;
            if (i === 0) ctx.moveTo(n(p[0]), n(p[1]));
            else ctx.lineTo(n(p[0]), n(p[1]));
          }
          if (cmd[4] !== false && s(cmd[4]) !== 'open') ctx.closePath();
          if (cmd[2]) { ctx.fillStyle = String(s(cmd[2])); ctx.fill(); }
          if (cmd[3]) { ctx.strokeStyle = String(s(cmd[3])); ctx.lineWidth = n(cmd[5], 1); ctx.stroke(); }
          break;
        }
        case 'clip-push': {
          ctx.save();
          ctx.beginPath();
          ctx.rect(n(cmd[1]), n(cmd[2]), n(cmd[3]), n(cmd[4]));
          ctx.clip();
          break;
        }
        case 'clip-pop': {
          ctx.restore();
          break;
        }
        case 'push-translate': {
          ctx.save();
          ctx.translate(n(cmd[1]), n(cmd[2]));
          break;
        }
        case 'pop-translate': {
          ctx.restore();
          break;
        }
        case 'scene': {
          // (scene sceneId viewId x y w h)
          const sceneId = String(s(cmd[1]));
          const svId = String(s(cmd[2]));
          const x = n(cmd[3]), y = n(cmd[4]), sw = n(cmd[5]), sh = n(cmd[6]);
          if (this._threeHooked && Host.Display3D) {
            Host.Display3D.renderInto(ctx, carrierId, sceneId, svId, x, y, sw, sh, viewId);
          } else {
            ctx.fillStyle = '#0a0e18';
            ctx.fillRect(x, y, sw, sh);
            ctx.strokeStyle = '#2a3547';
            ctx.strokeRect(x, y, sw, sh);
            ctx.fillStyle = '#5a6a85';
            ctx.font = '11px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('三维视图 ' + sceneId, x + sw / 2, y + sh / 2);
          }
          break;
        }
        case 'image': {
          // (image url x y w h) — 仅允许项目内资源
          const url = String(s(cmd[1]));
          const img = new Image();
          img.onload = () => {
            try { ctx.drawImage(img, n(cmd[2]), n(cmd[3]), n(cmd[4]), n(cmd[5])); } catch (e) {}
            if (carrierId) this.markDirty(carrierId); else if (viewId) this.markViewDirty(viewId);
          };
          img.src = url;
          break;
        }
        default:
          break;
      }
    }
  },

  // 供 Three 模块挂接
  hookThree(fn) { this._threeHooked = true; }
};

})();
