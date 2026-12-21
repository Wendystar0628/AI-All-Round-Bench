/* 显示设备：接收各系统提交的可复制图形数据并按提交内容绘制。
 * - 每个系统一块 2D 表面（画布），画面只由提交的命令列表决定；
 * - 三维视图用共享的 WebGL 渲染器渲染到离屏画布后贴入 2D 表面，
 *   因此裁剪、遮挡、嵌套与投送都由同一套合成顺序保证；
 * - 设备不推进场景状态：相同的提交得到相同的画面。
 */
(function (root) {
  'use strict';
  var NOS = root.NOS = root.NOS || {};
  var Host = NOS.Host;

  var Device = NOS.Device = {
    surfaces: [],
    glCanvas: null, gl: null, renderer: null, lost: false, scale: 1
  };

  function makeCanvas(w, h) {
    if (typeof document !== 'undefined') {
      var c = document.createElement('canvas');
      c.width = w; c.height = h;
      return c;
    }
    return { width: w, height: h, getContext: function () { return null; } };
  }

  Device.createSurface = function (sys, w, h) {
    var s = { w: w, h: h, ps: 1, canvas: makeCanvas(w, h), ctx: null, dirty: true, sys: sys };
    s.ctx = s.canvas.getContext ? s.canvas.getContext('2d') : null;
    sys.surface = s;
    sys.inputQ.push({ type: 'resize', w: w, h: h });
    Device.surfaces.push(s);
    return s;
  };

  Device.setSurfaceSize = function (sys, w, h, ps) {
    var s = sys.surface;
    if (!s) return;
    if (ps) s.ps = ps;
    var cw = Math.max(1, Math.round(w * s.ps)), ch = Math.max(1, Math.round(h * s.ps));
    if (s.w === w && s.h === h && s.canvas.width === cw && s.canvas.height === ch) return;
    s.w = w; s.h = h;
    s.canvas.width = cw; s.canvas.height = ch;
    s.dirty = true; sys.dirty = true;
    sys.inputQ.push({ type: 'resize', w: w, h: h });
  };

  Device.submit2d = function (sys, viewId, cmds) {
    if (viewId === 1) { sys.frame = cmds; }
    else {
      var v = sys.views[viewId] || (sys.views[viewId] = {});
      v.cmds = cmds;
    }
    sys.dirty = true;
  };

  Device.submit3d = function (sys, viewId, layer, data) {
    var v = sys.views[viewId] || (sys.views[viewId] = {});
    v.layers = v.layers || {};
    v.layers[layer] = data;
    v.dirty3d = true;
    sys.dirty = true;
  };

  Device.loadScene = function (sys, key, data) {
    var parsed = (typeof data === 'string') ? JSON.parse(data) : data;
    sys.scenes[key] = parsed;
    var mem = (typeof data === 'string') ? data.length * 2 : NOS.sizeOf(parsed, 3);
    mem += 200000;   // 载入显示设备的几何、贴图与实例占用
    if (!Host.memAllocChain || Host.memAllocChain(sys, mem)) { }
    sys.deviceMem = (sys.deviceMem || 0) + mem;
    return mem;
  };

  Device.pick = function (sys, viewId, x, y) {
    if (NOS.Scene3D && NOS.Scene3D.pick) return NOS.Scene3D.pick(sys, viewId, x, y);
    return null;
  };

  Device.query = function (sys, cmd, arg) {
    if (cmd === 'size') return { w: sys.surface ? sys.surface.w : 0, h: sys.surface ? sys.surface.h : 0 };
    if (cmd === 'mem') return sys.deviceMem || 0;
    return null;
  };

  Device.snapshotState = function (sys) {
    return { frame: sys.frame, views: sys.views, scenes: sys.scenes };
  };
  Device.restoreState = function (sys, st) {
    if (!st) return;
    sys.frame = st.frame;
    sys.views = st.views || {};
    sys.scenes = st.scenes || {};
    if (NOS.Scene3D && NOS.Scene3D.dropSystem) NOS.Scene3D.dropSystem(sys);
    sys.dirty = true;
  };
  Device.destroy = function (sys) {
    var i = Device.surfaces.indexOf(sys.surface);
    if (i >= 0) Device.surfaces.splice(i, 1);
    if (NOS.Scene3D && NOS.Scene3D.dropSystem) NOS.Scene3D.dropSystem(sys);
    sys.surface = null;
  };
  Device.invalidate = function (sys) {
    var all = Host.collectSubtree(sys, []);
    for (var i = 0; i < all.length; i++) {
      all[i].dirty = true;
      if (NOS.Scene3D && NOS.Scene3D.dropSystem) NOS.Scene3D.dropSystem(all[i]);
    }
  };

  // ---------- 2D 命令绘制 ----------
  function fontOf(f) { return f || '13px "Microsoft YaHei UI",sans-serif'; }

  var currentPs = 1;

  function drawCmds(ctx, sys, cmds, ox, oy, clip) {
    if (!cmds || !ctx) return;
    var stack = [];
    for (var i = 0; i < cmds.length; i++) {
      var c = cmds[i];
      if (!c) continue;
      var t = c[0];
      switch (t) {
        case 'r': ctx.fillStyle = c[5]; ctx.fillRect(c[1] + ox, c[2] + oy, c[3], c[4]); break;
        case 'rr': {
          var x = c[1] + ox, y = c[2] + oy, w = c[3], h = c[4], r = Math.min(c[5], w / 2, h / 2);
          ctx.fillStyle = c[6];
          ctx.beginPath();
          ctx.moveTo(x + r, y);
          ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
          ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
          ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
          ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y);
          ctx.closePath(); ctx.fill();
          break;
        }
        case 's':
          ctx.strokeStyle = c[5]; ctx.lineWidth = c[6] || 1;
          ctx.strokeRect(c[1] + ox + 0.5, c[2] + oy + 0.5, c[3] - 1, c[4] - 1);
          break;
        case 't':
          ctx.font = fontOf(c[4]); ctx.fillStyle = c[5];
          ctx.textAlign = c[6] === 1 ? 'center' : (c[6] === 2 ? 'right' : 'left');
          ctx.textBaseline = 'alphabetic';
          ctx.fillText(String(c[3]), c[1] + ox, c[2] + oy);
          break;
        case 'l':
          ctx.strokeStyle = c[5]; ctx.lineWidth = c[6] || 1;
          ctx.beginPath(); ctx.moveTo(c[1] + ox, c[2] + oy); ctx.lineTo(c[3] + ox, c[4] + oy); ctx.stroke();
          break;
        case 'pl':
          ctx.strokeStyle = c[2]; ctx.lineWidth = c[3] || 1;
          ctx.beginPath();
          for (var p = 0; p < c[1].length; p += 2) {
            if (p === 0) ctx.moveTo(c[1][p] + ox, c[1][p + 1] + oy);
            else ctx.lineTo(c[1][p] + ox, c[1][p + 1] + oy);
          }
          if (c[4]) ctx.closePath();
          ctx.stroke();
          break;
        case 'c':
          ctx.fillStyle = c[4];
          ctx.beginPath(); ctx.arc(c[1] + ox, c[2] + oy, c[3], 0, Math.PI * 2); ctx.fill();
          break;
        case 'e':
          ctx.fillStyle = c[5];
          ctx.beginPath(); ctx.ellipse(c[1] + ox, c[2] + oy, c[3], c[4], 0, 0, Math.PI * 2); ctx.fill();
          break;
        case 'grad': {
          var g = c[7] ? ctx.createLinearGradient(0, c[2] + oy, 0, c[2] + c[4] + oy)
            : ctx.createLinearGradient(c[1] + ox, 0, c[1] + c[3] + ox, 0);
          g.addColorStop(0, c[5]); g.addColorStop(1, c[6]);
          ctx.fillStyle = g; ctx.fillRect(c[1] + ox, c[2] + oy, c[3], c[4]);
          break;
        }
        case 'clip':
          ctx.save();
          ctx.beginPath(); ctx.rect(c[1] + ox, c[2] + oy, c[3], c[4]); ctx.clip();
          stack.push(1);
          break;
        case 'unclip':
          if (stack.length) { ctx.restore(); stack.pop(); }
          break;
        case 'img':
          var im = sys.images && sys.images[c[1]];
          if (im && im.canvas) ctx.drawImage(im.canvas, c[2] + ox, c[3] + oy, c[4], c[5]);
          break;
        case 'view':
          drawView(ctx, sys, c[1], c[2] + ox, c[3] + oy, c[4], c[5]);
          break;
        case 'vp':
          drawChildSurface(ctx, c[1], c[2] + ox, c[3] + oy, c[4], c[5]);
          break;
        case 'v3':
          draw3d(ctx, sys, c[1], c[2] + ox, c[3] + oy, c[4], c[5]);
          break;
        case 'pj':
          drawProjection(ctx, c[1], c[2] + ox, c[3] + oy, c[4], c[5]);
          break;
      }
    }
    while (stack.length) { ctx.restore(); stack.pop(); }
  }

  function drawView(ctx, sys, viewId, x, y, w, h) {
    var v = sys.views[viewId];
    if (!v || !v.cmds) return;
    ctx.save();
    ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    drawCmds(ctx, sys, v.cmds, x, y);
    ctx.restore();
  }

  function drawChildSurface(ctx, sysId, x, y, w, h) {
    var child = Host.systems[sysId];
    if (!child || !child.surface) return;
    var s = child.surface;
    var ps = currentPs;
    var cw = Math.max(1, Math.round(w)), ch = Math.max(1, Math.round(h));
    if (s.w !== cw || s.h !== ch || s.ps !== ps) {
      s.w = cw; s.h = ch; s.ps = ps;
      s.canvas.width = Math.max(1, Math.round(cw * ps)); s.canvas.height = Math.max(1, Math.round(ch * ps));
      s.dirty = true;
      child.inputQ.push({ type: 'resize', w: cw, h: ch });
    }
    if (s.dirty) Device.render(child);
    ctx.drawImage(s.canvas, 0, 0, s.canvas.width, s.canvas.height, x, y, w, h);
  }

  function draw3d(ctx, sys, viewId, x, y, w, h) {
    if (!NOS.Scene3D) return;
    var img = NOS.Scene3D.renderView(sys, viewId, Math.max(2, Math.round(w)), Math.max(2, Math.round(h)));
    if (img) {
      ctx.save();
      ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
      ctx.drawImage(img.canvas, img.sx, img.sy, img.sw, img.sh, x, y, w, h);
      ctx.restore();
    }
  }

  function drawProjection(ctx, projId, x, y, w, h) {
    var p = Host.projs[projId];
    if (!p) return;
    var src = Host.systems[p.srcSys];
    if (!src) return;
    ctx.save();
    ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    drawView(ctx, src, p.srcView, x, y, w, h);
    ctx.restore();
  }

  // 把某个系统的某个视图画到宿主提供的画布上（根桌面的投送窗口用）
  Device.renderViewTo = function (canvas, sysId, viewId, w, h, ps) {
    var sys = Host.systems[sysId];
    if (!sys || !canvas) return false;
    var ctx = canvas.getContext('2d');
    var prev = currentPs;
    currentPs = ps || 1;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(currentPs, 0, 0, currentPs, 0, 0);
    drawView(ctx, sys, viewId, 0, 0, w, h);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    currentPs = prev;
    return true;
  };

  Device.render = function (sys) {
    var s = sys.surface;
    if (!s || !s.ctx) { sys.dirty = false; return; }
    var ctx = s.ctx;
    var prevPs = currentPs;
    currentPs = s.ps || 1;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, s.canvas.width, s.canvas.height);
    ctx.setTransform(currentPs, 0, 0, currentPs, 0, 0);
    if (sys.frame) drawCmds(ctx, sys, sys.frame, 0, 0);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    currentPs = prevPs;
    s.dirty = false;
    sys.dirty = false;
  };

  Device.renderAll = function () {
    var list = Host.list.slice();
    list.sort(function (a, b) { return b.depth - a.depth; });
    for (var i = 0; i < list.length; i++) {
      var sys = list[i];
      if (!sys.surface) continue;
      if (sys.dirty || sys.surface.dirty) Device.render(sys);
    }
  };

  Device.image = function (sys, key, w, h, drawFn) {
    var c = makeCanvas(w, h);
    var ctx = c.getContext('2d');
    drawFn(ctx);
    sys.images = sys.images || {};
    sys.images[key] = { canvas: c, w: w, h: h };
    return 1;
  };
})(typeof window !== 'undefined' ? window : globalThis);
