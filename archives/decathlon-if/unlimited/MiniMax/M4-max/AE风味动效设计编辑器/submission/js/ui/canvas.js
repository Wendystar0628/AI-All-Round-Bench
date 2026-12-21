/* 合成画布：WebGL 画面 + 叠加层（选择框、手柄、运动路径、控制点、场、灯光、摄像机、三维轴）与直接编辑工具 */
(function () {
  'use strict';
  const AE = window.AE, M = AE.Model, U = AE.U, C = AE.Content, P = AE.Path, G = AE.Geom, R = AE.Renderer, A = AE.App, UI = AE.UI;
  const CV = (AE.Canvas = {});
  let glc, ovc, ctx, wrap, hud, W = 1, H = 1, dpr = 1, scale = 1, ox = 0, oy = 0, cam = null;
  let handles = [], editPts = [], hover = null, drag = null, pen = null, spaceDown = false, lastMouse = null;
  const COL = { sel: '#4f9bff', box: '#ff9a3c', path: '#7fd0ff', key: '#ffd24a', field: '#b05fc4', light: '#ffe27a', cam: '#9ad0ff' };
  const AX = [[1, 0, 0, '#ff6b6b'], [0, 1, 0, '#5dd08a'], [0, 0, 1, '#5d9bff']];
  const d2 = (v) => [v[0], v[1]];

  CV.init = () => {
    glc = document.getElementById('gl'); ovc = document.getElementById('overlay'); wrap = document.getElementById('canvas-wrap'); hud = document.getElementById('canvas-hud');
    ctx = ovc.getContext('2d');
    if (!R.init(glc)) hud.textContent = '此浏览器不支持 WebGL 2，无法渲染画面。';
    new ResizeObserver(() => { resize(); A.requestRender(); }).observe(wrap);
    resize();
    ovc.addEventListener('pointerdown', onDown); ovc.addEventListener('pointermove', onMove); ovc.addEventListener('pointerup', onUp); ovc.addEventListener('pointercancel', onUp);
    ovc.addEventListener('dblclick', onDbl); ovc.addEventListener('wheel', onWheel, { passive: false }); ovc.addEventListener('contextmenu', onCtx);
    A.on('view', () => A.requestRender());
    A.on('tool', () => { ovc.style.cursor = A.tool === 'hand' ? 'grab' : A.tool === 'pen' || A.tool === 'rect' || A.tool === 'ellipse' || A.tool === 'text' || A.tool === 'pin' ? 'crosshair' : 'default'; if (A.tool !== 'pen') pen = null; A.requestRender(); });
    window.addEventListener('keydown', (e) => { if (e.code === 'Space' && !UI.isTyping(e)) spaceDown = true; });
    window.addEventListener('keyup', (e) => { if (e.code === 'Space') spaceDown = false; });
  };
  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = Math.max(2, Math.round(wrap.clientWidth * dpr)); H = Math.max(2, Math.round(wrap.clientHeight * dpr));
    glc.width = W; glc.height = H; ovc.width = W; ovc.height = H;
    layout();
  }
  function layout() {
    const c = A.comp();
    if (!c) return;
    const fit = Math.min((W - 56 * dpr) / c.width, (H - 56 * dpr) / c.height);
    scale = Math.max(0.02, fit * A.view.zoom);
    ox = W / 2 - (c.width / 2 + A.view.x) * scale; oy = H / 2 - (c.height / 2 + A.view.y) * scale;
  }
  CV.fit = () => { A.view.zoom = 1; A.view.x = 0; A.view.y = 0; A.emit('view'); };
  CV.zoomAt = (sx, sy, f) => {
    const c = toComp(sx, sy), z = U.clamp(A.view.zoom * f, 0.1, 32), s2 = scale * (z / A.view.zoom);
    A.view.zoom = z; A.view.x = c[0] - c.width / 2 - (sx - W / 2) / s2; A.view.y = c[1] - c.height / 2 - (sy - H / 2) / s2;
    A.emit('view');
  };
  const S = (x, y) => [ox + x * scale, oy + y * scale];
  const toComp = (sx, sy) => [(sx - ox) / scale, (sy - oy) / scale];
  function project(p) {
    if (cam && !cam.ortho) {
      const q = U.m4.tp4(cam.viewProj, p[0], p[1], p[2]);
      if (q[3] <= 1e-6) return null;
      const c = A.comp();
      return S((q[0] / q[3] * 0.5 + 0.5) * c.width, (1 - (q[1] / q[3] * 0.5 + 0.5)) * c.height);
    }
    return S(p[0], p[1]);
  }
  function ray(cx, cy) {
    if (cam && !cam.ortho) {
      const inv = U.m4.invert(cam.viewProj), c = A.comp(), nx = (cx / c.width) * 2 - 1, ny = 1 - (cy / c.height) * 2;
      const a = U.m4.tp4(inv, nx, ny, -1), b = U.m4.tp4(inv, nx, ny, 1);
      const o = [a[0] / a[3], a[1] / a[3], a[2] / a[3]], e = [b[0] / b[3], b[1] / b[3], b[2] / b[3]], d = [e[0] - o[0], e[1] - o[1], e[2] - o[2]], l = Math.hypot(d[0], d[1], d[2]) || 1;
      return { o, d: [d[0] / l, d[1] / l, d[2] / l] };
    }
    return { o: [cx, cy, 1e6], d: [0, 0, -1] };
  }
  // 图层上的世界坐标点 → 屏幕：三维图层过摄像机，二维图层按合成坐标直接映射（与渲染器的二维 / 三维管线一致）
  const projL = (L, p) => (L && L.is3D ? project(p) : S(p[0], p[1]));
  // 屏幕一点 → 图层局部坐标：二维图层直接反算；三维图层取鼠标射线与图层所在平面的交点
  function localAt(L, sx, sy, t) {
    const mat = M.layerMatrix(L, t), inv = U.m4.invert(mat), cp = toComp(sx, sy);
    if (L.is3D && cam && !cam.ortho) {
      const r = ray(cp[0], cp[1]), o = [mat[12], mat[13], mat[14]], n = [mat[8], mat[9], mat[10]];
      const den = r.d[0] * n[0] + r.d[1] * n[1] + r.d[2] * n[2];
      if (Math.abs(den) > 1e-9) { const tt = ((o[0] - r.o[0]) * n[0] + (o[1] - r.o[1]) * n[1] + (o[2] - r.o[2]) * n[2]) / den; if (tt > 0) return U.m4.point(inv, [r.o[0] + r.d[0] * tt, r.o[1] + r.d[1] * tt, r.o[2] + r.d[2] * tt]); }
    }
    return U.m4.point(inv, [cp[0], cp[1], 0]);
  }
  const worldOf = (L, t) => M.layerMatrix(L, t);
  const parentMat = (L, t) => (L.parent ? M.layerMatrix(M.findLayer(A.comp(), L.parent), t) : U.m4.ident());
  const localBox = (L, t) => {
    if (L.type === 'null' || L.type === 'light' || L.type === 'camera' || L.type === 'particle' || L.type === 'sound' || L.type === 'adjust') return { x0: -40, y0: -40, x1: 40, y1: 40, z0: -40, z1: 40 };
    const b = C.layerBounds(L, t);
    let z0 = 0, z1 = 0;
    if (L.type === 'geo') { const m = C.geoMesh(L, t); if (m) { const g = G.bounds(m); z0 = g.min[2]; z1 = g.max[2]; } }
    return { x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1, z0, z1 };
  };

  /* ================= 绘制 ================= */
  CV.draw = () => {
    const comp = A.comp(), t = A.time;
    if (!comp) return;
    layout();
    cam = R.cameraOf(comp, t);
    if (R.ready()) {
      const rt = R.render(comp, t, U.clamp(scale, 0.05, 3));
      R.present(rt, [(ox / W) * 2 - 1, 1 - ((oy + comp.height * scale) / H) * 2, ((ox + comp.width * scale) / W) * 2 - 1, 1 - (oy / H) * 2]);
      R.release(rt);
    }
    drawOverlay(comp, t);
    const st = R.stats;
    hud.textContent = comp.name + '  ' + comp.width + '×' + comp.height + '  ' + comp.fps + 'fps  帧 ' + Math.round(t * comp.fps) + '/' + Math.round(comp.duration * comp.fps) + '  缩放 ' + Math.round((scale / dpr) * 100) + '%\n渲染 ' + st.ms.toFixed(0) + 'ms  三角 ' + (st.tris / 1000).toFixed(1) + 'k  粒子 ' + st.particles + (cam.cam ? '  摄像机 ' + cam.cam.name : '');
  };
  function line(a, b) { ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); }
  function dot(p, r, fill, stroke) { ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, 7); if (fill) { ctx.fillStyle = fill; ctx.fill(); } if (stroke) { ctx.strokeStyle = stroke; ctx.stroke(); } }
  function square(p, r, fill, stroke) { ctx.beginPath(); ctx.rect(p[0] - r, p[1] - r, r * 2, r * 2); if (fill) { ctx.fillStyle = fill; ctx.fill(); } if (stroke) { ctx.strokeStyle = stroke; ctx.stroke(); } }
  function label(p, text, color) { ctx.font = 11 * dpr + 'px "Microsoft YaHei UI",sans-serif'; ctx.fillStyle = color || '#cfd4dc'; ctx.fillText(text, p[0] + 5 * dpr, p[1] - 5 * dpr); }
  function circle3(c, r, axis) {
    ctx.beginPath();
    let started = false;
    for (let i = 0; i <= 48; i++) {
      const a = (i / 48) * U.TAU, u = Math.cos(a) * r, v = Math.sin(a) * r;
      const p = axis === 0 ? project([c[0], c[1] + u, c[2] + v]) : axis === 1 ? project([c[0] + u, c[1], c[2] + v]) : project([c[0] + u, c[1] + v, c[2]]);
      if (!p) { started = false; continue; }
      if (!started) { ctx.moveTo(p[0], p[1]); started = true; } else ctx.lineTo(p[0], p[1]);
    }
    ctx.stroke();
  }
  function drawOverlay(comp, t) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.lineWidth = dpr;
    const c0 = S(0, 0), c1 = S(comp.width, comp.height);
    // 合成边框
    ctx.strokeStyle = 'rgba(255,255,255,.28)'; ctx.strokeRect(c0[0] - 0.5, c0[1] - 0.5, c1[0] - c0[0] + 1, c1[1] - c0[1] + 1);
    if (A.show.grid) {
      ctx.strokeStyle = 'rgba(255,255,255,.06)'; ctx.beginPath();
      const step = scale > 3 ? 20 : scale > 1 ? 100 : 200;
      for (let x = step; x < comp.width; x += step) { const p = S(x, 0); ctx.moveTo(p[0], c0[1]); ctx.lineTo(p[0], c1[1]); }
      for (let y = step; y < comp.height; y += step) { const p = S(0, y); ctx.moveTo(c0[0], p[1]); ctx.lineTo(c1[0], p[1]); }
      ctx.stroke();
    }
    if (A.show.safe) {
      ctx.strokeStyle = 'rgba(120,200,255,.35)'; ctx.setLineDash([6 * dpr, 4 * dpr]);
      const m = 0.05; ctx.strokeRect(c0[0] + (c1[0] - c0[0]) * m, c0[1] + (c1[1] - c0[1]) * m, (c1[0] - c0[0]) * (1 - 2 * m), (c1[1] - c0[1]) * (1 - 2 * m));
      ctx.setLineDash([]);
    }
    handles = []; editPts = [];
    const primary = A.layer();
    // 空间场
    if (A.show.fields) for (const f of M.project().fields || []) {
      if (!f.visible) continue;
      const c = M.evalProp(f, 'position', t), r = M.evalProp(f, 'radius', t);
      ctx.strokeStyle = COL.field; ctx.globalAlpha = 0.7;
      if (cam && !cam.ortho) { circle3(c, r, 2); ctx.globalAlpha = 0.35; circle3(c, r, 0); circle3(c, r, 1); ctx.globalAlpha = 0.7; }
      else { ctx.beginPath(); ctx.arc(S(c[0], c[1])[0], S(c[0], c[1])[1], r * scale, 0, 7); ctx.stroke(); }
      const pc = project(c);
      if (pc) { dot(pc, 4 * dpr, COL.field); if (f.type === 'falloff') { const d = M.evalProp(f, 'direction', t), l = Math.hypot(d[0], d[1], d[2]); if (l > 1e-6) { const e = project([c[0] + (d[0] / l) * r * 0.4, c[1] + (d[1] / l) * r * 0.4, c[2] + (d[2] / l) * r * 0.4]); if (e) line(pc, e); } } if (f.type === 'vortex') { ctx.beginPath(); ctx.arc(pc[0], pc[1], 9 * dpr, 0.3, 5.2); ctx.stroke(); } label(pc, f.name, COL.field); }
      ctx.globalAlpha = 1;
    }
    // 灯光、摄像机、空对象
    if (A.show.gizmos) for (const L of comp.layers) {
      if (!L.visible || !M.layerActive(L, t)) continue;
      const isSel0 = A.sel.indexOf(L.id) >= 0;
      if (!isSel0 && !A.show.allGizmos && !(L.type === 'camera' && cam && cam.cam === L)) continue;
      const mat = M.layerMatrix(L, t), pos = [mat[12], mat[13], mat[14]], sp = projL(L, pos);
      if (L.type === 'light') {
        const poi = M.evalProp(L, 'light.poi', t), isSel = A.sel.indexOf(L.id) >= 0;
        ctx.strokeStyle = COL.light; ctx.globalAlpha = isSel ? 1 : 0.6;
        if (sp) {
          if (L.light.kind === 'directional') { const e = project(poi); if (e) { line(sp, e); dot(e, 3 * dpr, COL.light); } }
          else { ctx.beginPath(); ctx.arc(sp[0], sp[1], 7 * dpr, 0, 7); ctx.stroke(); for (let k = 0; k < 4; k++) { const a = (k / 4) * U.TAU + 0.4; line(sp, [sp[0] + Math.cos(a) * 11 * dpr, sp[1] + Math.sin(a) * 11 * dpr]); } if (isSel) { ctx.globalAlpha = 0.25; circle3(pos, Math.max(1, M.evalProp(L, 'light.falloff', t)) / 3, 2); } }
          label(sp, L.name, COL.light);
        }
        ctx.globalAlpha = 1;
      } else if (L.type === 'camera') {
        const isSel = A.sel.indexOf(L.id) >= 0, active = cam.cam === L;
        ctx.strokeStyle = COL.cam; ctx.globalAlpha = isSel ? 1 : 0.55;
        if (sp) {
          const poi = M.evalProp(L, 'camera.poi', t), e = project(poi);
          if (e) line(sp, e);
          if (!active && e) { const f = Math.tan((M.evalProp(L, 'camera.fov', t) * U.DEG) / 2) * 0.35 * Math.hypot(poi[0] - pos[0], poi[1] - pos[1], poi[2] - pos[2]); const up = [mat[4], mat[5], mat[6]], rt = [mat[0], mat[1], mat[2]]; const q = [[1, 1], [1, -1], [-1, -1], [-1, 1]].map((s) => project([poi[0] + rt[0] * f * s[0] + up[0] * f * s[1] * 0.56, poi[1] + rt[1] * f * s[0] + up[1] * f * s[1] * 0.56, poi[2] + rt[2] * f * s[0] + up[2] * f * s[1] * 0.56])); for (let k = 0; k < 4; k++) { if (q[k]) line(sp, q[k]); if (q[k] && q[(k + 1) % 4]) line(q[k], q[(k + 1) % 4]); } }
          ctx.strokeRect(sp[0] - 7 * dpr, sp[1] - 5 * dpr, 14 * dpr, 10 * dpr);
          label(sp, L.name + (active ? '（当前）' : ''), COL.cam);
        }
        ctx.globalAlpha = 1;
      } else if (L.type === 'null') {
        if (!sp) continue;
        const isSel = A.sel.indexOf(L.id) >= 0;
        ctx.strokeStyle = isSel ? COL.sel : 'rgba(220,225,235,.7)'; ctx.globalAlpha = isSel ? 1 : 0.7;
        ctx.strokeRect(sp[0] - 6 * dpr, sp[1] - 6 * dpr, 12 * dpr, 12 * dpr); line([sp[0] - 10 * dpr, sp[1]], [sp[0] + 10 * dpr, sp[1]]); line([sp[0], sp[1] - 10 * dpr], [sp[0], sp[1] + 10 * dpr]);
        if (isSel) label(sp, L.name, COL.sel);
        ctx.globalAlpha = 1;
      }
    }
    // 运动路径（选中图层）
    if (A.show.paths) for (const L of A.layers()) {
      if (L.type === 'camera' || L.type === 'light') continue;
      const pr = M.getProp(L, 'transform.position');
      if (!pr || !pr.keys || pr.keys.length < 2 || L.type === 'null') continue;
      drawMotionPath(L, pr, t);
    }
    if (primary && cam && cam.cam && A.sel.length === 1 && primary.type === 'camera') { const pr = M.getProp(primary, 'transform.position'); if (pr.keys && pr.keys.length > 1) drawMotionPath(primary, pr, t, true); }
    // 选择框与手柄
    for (const L of A.layers()) {
      if (L.type === 'null' || L.type === 'camera' || L.type === 'light') continue;
      const first = L === primary;
      drawBox(L, t, first, hover === L.id);
    }
    // 蒙版轮廓
    if (primary && primary.masks.length) {
      ctx.strokeStyle = 'rgba(255,220,90,.9)'; ctx.setLineDash([4 * dpr, 3 * dpr]);
      const mat = M.layerMatrix(primary, t);
      for (const mk of primary.masks) {
        if (!mk.visible) continue;
        const cnts = C.maskCnts(primary, mk, t);
        for (const c of cnts) { ctx.beginPath(); for (let i = 0; i < c.pts.length; i += 2) { const p = projL(primary, U.m4.point(mat, [c.pts[i], c.pts[i + 1], 0])); if (!p) continue; if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); } ctx.closePath(); ctx.stroke(); }
      }
      ctx.setLineDash([]);
    }
    // 图钉
    if (primary && primary.type === 'geo' && primary.geo.deform.pins.length) {
      const mat = M.layerMatrix(primary, t);
      primary.geo.deform.pins.forEach((pin, i) => {
        const lp = M.evalProp(primary, 'geo.deform.pins.' + i + '.position', t), wp = U.m4.point(mat, lp), sp = project(wp), rp = U.m4.point(mat, pin.rest), sr = project(rp);
        if (!sp) return;
        ctx.strokeStyle = '#ffd24a'; ctx.fillStyle = 'rgba(255,210,74,.25)';
        if (sr) { ctx.setLineDash([3 * dpr, 3 * dpr]); line(sr, sp); ctx.setLineDash([]); square(sr, 3 * dpr, null, '#ffd24a'); }
        dot(sp, 6 * dpr, 'rgba(255,210,74,.35)', '#ffd24a');
        handles.push({ x: sp[0], y: sp[1], kind: 'pin', i, r: 8 * dpr });
      });
    }
    // 路径编辑
    if (primary && A.pathEdit) drawPathEdit(primary, t);
    // 钢笔预览
    if (pen) {
      ctx.strokeStyle = '#fff'; ctx.setLineDash([4 * dpr, 3 * dpr]);
      const path = penPath(), mat = pen.mat;
      if (P.count(path)) { const c = P.flatten(path, 0.25); ctx.beginPath(); for (let i = 0; i < c.pts.length; i += 2) { const p = projL(pen.L, U.m4.point(mat, [c.pts[i], c.pts[i + 1], 0])); if (!p) continue; if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); } ctx.stroke(); }
      ctx.setLineDash([]);
      for (const q of pen.pts) { const p = projL(pen.L, U.m4.point(mat, [q.x, q.y, 0])); if (p) square(p, 3 * dpr, '#fff', '#000'); }
    }
    if (drag && drag.type === 'create' && drag.rect) { ctx.strokeStyle = '#fff'; ctx.setLineDash([4 * dpr, 3 * dpr]); const a = S(drag.rect[0], drag.rect[1]), b = S(drag.rect[2], drag.rect[3]); ctx.strokeRect(a[0], a[1], b[0] - a[0], b[1] - a[1]); ctx.setLineDash([]); }
  }
  function drawMotionPath(L, pr, t, world) {
    const c = A.comp(), pm = world ? U.m4.ident() : parentMat(L, t), f0 = Math.max(0, Math.floor(pr.keys[0].t * c.fps)), f1 = Math.min(Math.round(c.duration * c.fps), Math.ceil(pr.keys[pr.keys.length - 1].t * c.fps));
    const pj = (p) => (world || L.is3D ? project(p) : S(p[0], p[1]));
    ctx.strokeStyle = COL.path; ctx.globalAlpha = 0.85; ctx.beginPath();
    let started = false;
    const pts = [];
    for (let f = f0; f <= f1; f++) {
      const v = M.keyValue(pr, f / c.fps), p = pj(U.m4.point(pm, v));
      if (!p) { started = false; continue; }
      pts.push(p);
      if (!started) { ctx.moveTo(p[0], p[1]); started = true; } else ctx.lineTo(p[0], p[1]);
    }
    ctx.stroke();
    ctx.fillStyle = COL.path;
    pts.forEach((p, i) => { ctx.beginPath(); ctx.arc(p[0], p[1], ((f0 + i) % 6 === 0 ? 2 : 1) * dpr, 0, 7); ctx.fill(); });
    ctx.globalAlpha = 1;
    const hs = M.spatialHandles(pr);
    pr.keys.forEach((k, i) => {
      const p = pj(U.m4.point(pm, k.v));
      if (!p) return;
      const sel = A.keySel.some((q) => q.id === L.id && q.path === 'transform.position' && Math.abs(q.t - k.t) < 1e-4);
      square(p, (sel ? 5 : 4) * dpr, sel ? COL.key : '#fff', '#000');
      handles.push({ x: p[0], y: p[1], kind: 'mkey', i, r: 7 * dpr });
      if (k.sp === 'point' || (sel && hs[i])) {
        for (const h of hs[i] ? [[hs[i].hout, 'out'], [hs[i].hin, 'in']] : []) {
          if (!h[0]) continue;
          const e = pj(U.m4.point(pm, h[0]));
          if (!e) continue;
          ctx.strokeStyle = COL.key; line(p, e); dot(e, 3.5 * dpr, COL.key, '#000');
          handles.push({ x: e[0], y: e[1], kind: 'mhandle', i, which: h[1], r: 7 * dpr });
        }
      }
    });
  }
  function drawBox(L, t, first, hovered) {
    const b = localBox(L, t), mat = M.layerMatrix(L, t), is3 = L.is3D;
    const zs = is3 ? [b.z0, b.z1] : [0];
    const cs = [];
    for (const z of zs) for (const q of [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]]) { const p = projL(L, U.m4.point(mat, [q[0], q[1], z])); if (!p) return; cs.push(p); }
    ctx.strokeStyle = hovered ? '#fff' : first ? COL.sel : 'rgba(79,155,255,.6)';
    ctx.lineWidth = (first ? 1.5 : 1) * dpr;
    ctx.beginPath(); ctx.moveTo(cs[0][0], cs[0][1]); for (let i = 1; i < 4; i++) ctx.lineTo(cs[i][0], cs[i][1]); ctx.closePath(); ctx.stroke();
    if (is3) { ctx.beginPath(); ctx.moveTo(cs[4][0], cs[4][1]); for (let i = 5; i < 8; i++) ctx.lineTo(cs[i][0], cs[i][1]); ctx.closePath(); for (let i = 0; i < 4; i++) { ctx.moveTo(cs[i][0], cs[i][1]); ctx.lineTo(cs[i + 4][0], cs[i + 4][1]); } ctx.stroke(); }
    if (first) {
      const cx = (cs[0][0] + cs[2][0]) / 2, cy = (cs[0][1] + cs[2][1]) / 2;
      if (!is3 && !A.pathEdit) {
        const mids = [[(cs[0][0] + cs[1][0]) / 2, (cs[0][1] + cs[1][1]) / 2], [(cs[1][0] + cs[2][0]) / 2, (cs[1][1] + cs[2][1]) / 2], [(cs[2][0] + cs[3][0]) / 2, (cs[2][1] + cs[3][1]) / 2], [(cs[3][0] + cs[0][0]) / 2, (cs[3][1] + cs[0][1]) / 2]];
        cs.concat(mids).forEach((p, i) => { square(p, 3.5 * dpr, '#fff', COL.sel); handles.push({ x: p[0], y: p[1], kind: 'scale', i, r: 7 * dpr }); });
        // 旋转区：四角外侧
        for (let i = 0; i < 4; i++) { const dx = cs[i][0] - cx, dy = cs[i][1] - cy, l = Math.hypot(dx, dy) || 1; handles.push({ x: cs[i][0] + (dx / l) * 12 * dpr, y: cs[i][1] + (dy / l) * 12 * dpr, kind: 'rot', r: 8 * dpr }); }
      }
      // 锚点
      const anc = M.evalProp(L, 'transform.anchor', t), ap = projL(L, U.m4.point(mat, anc));
      if (ap) {
        ctx.strokeStyle = COL.box; ctx.lineWidth = dpr;
        ctx.beginPath(); ctx.arc(ap[0], ap[1], 5 * dpr, 0, 7); ctx.moveTo(ap[0] - 9 * dpr, ap[1]); ctx.lineTo(ap[0] + 9 * dpr, ap[1]); ctx.moveTo(ap[0], ap[1] - 9 * dpr); ctx.lineTo(ap[0], ap[1] + 9 * dpr); ctx.stroke();
        handles.push({ x: ap[0], y: ap[1], kind: 'anchor', r: 7 * dpr });
        if (is3) {
          const o = [mat[12], mat[13], mat[14]], wpp = cam && !cam.ortho ? (Math.hypot(cam.pos[0] - o[0], cam.pos[1] - o[1], cam.pos[2] - o[2]) * Math.tan((cam.fov * U.DEG) / 2) * 2) / A.comp().width : 1 / scale, len = 58 * dpr * wpp;
          AX.forEach((ax, i) => {
            const e = project([o[0] + ax[0] * len, o[1] + ax[1] * len, o[2] + ax[2] * len]);
            if (!e) return;
            ctx.strokeStyle = ax[3]; ctx.fillStyle = ax[3]; ctx.lineWidth = 2 * dpr; line(ap, e);
            const dx = e[0] - ap[0], dy = e[1] - ap[1], l = Math.hypot(dx, dy) || 1;
            ctx.beginPath(); ctx.moveTo(e[0], e[1]); ctx.lineTo(e[0] - (dx / l) * 9 * dpr - (dy / l) * 4 * dpr, e[1] - (dy / l) * 9 * dpr + (dx / l) * 4 * dpr); ctx.lineTo(e[0] - (dx / l) * 9 * dpr + (dy / l) * 4 * dpr, e[1] - (dy / l) * 9 * dpr - (dx / l) * 4 * dpr); ctx.closePath(); ctx.fill();
            handles.push({ x: e[0], y: e[1], kind: 'axis', i, r: 9 * dpr });
          });
        }
      }
      label(cs[0], L.name, COL.sel);
    }
    ctx.lineWidth = dpr;
  }
  // 正在编辑的路径：形状内容项、几何图层的源轮廓、蒙版路径
  function pathItem(L) {
    if (!A.pathEdit || !L) return null;
    if (A.pathEdit === 'geo:' + L.id) return L.geo && L.geo.source.type === 'path' ? { path: 'geo.source.path', id: A.pathEdit } : null;
    if (A.pathEdit.indexOf('mask:') === 0) { const i = +A.pathEdit.slice(5); return L.masks && L.masks[i] && L.masks[i].shape === 'path' ? { path: 'masks.' + i + '.path', id: A.pathEdit } : null; }
    const it = L.shape && L.shape.contents.find((q) => q.id === A.pathEdit);
    return it && it.kind === 'path' && it.type === 'bezier' ? { path: 'shape.contents.' + L.shape.contents.indexOf(it) + '.path', id: it.id } : null;
  }
  function drawPathEdit(L, t) {
    const it = pathItem(L);
    if (!it) { A.pathEdit = null; return; }
    const path = M.evalProp(L, it.path, t);
    if (!path || !path.pts) return;
    const mat = M.layerMatrix(L, t), n = P.count(path);
    ctx.strokeStyle = '#7fffd0'; ctx.lineWidth = dpr;
    const c = P.flatten(path, 0.25);
    ctx.beginPath();
    for (let i = 0; i < c.pts.length; i += 2) { const p = projL(L, U.m4.point(mat, [c.pts[i], c.pts[i + 1], 0])); if (!p) continue; if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); }
    if (path.closed) ctx.closePath();
    ctx.stroke();
    for (let i = 0; i < n; i++) {
      const o = i * 6, p = projL(L, U.m4.point(mat, [path.pts[o], path.pts[o + 1], 0]));
      if (!p) continue;
      for (const h of [['in', 2], ['out', 4]]) {
        const hx = path.pts[o + h[1]], hy = path.pts[o + h[1] + 1];
        if (Math.abs(hx - path.pts[o]) + Math.abs(hy - path.pts[o + 1]) < 1e-6) continue;
        const e = projL(L, U.m4.point(mat, [hx, hy, 0]));
        if (!e) continue;
        ctx.strokeStyle = '#ffd24a'; line(p, e); dot(e, 3.5 * dpr, '#ffd24a', '#000');
        editPts.push({ x: e[0], y: e[1], kind: 'h', i, which: h[0], r: 7 * dpr });
      }
      square(p, 4 * dpr, '#fff', '#0a8');
      editPts.push({ x: p[0], y: p[1], kind: 'p', i, r: 7 * dpr });
    }
  }

  /* ================= 拾取 ================= */
  function hitLayer(L, sx, sy, t, r) {
    const mat = M.layerMatrix(L, t), cx = (sx - ox) / scale, cy = (sy - oy) / scale;
    if (L.type === 'geo') {
      const w = C.geoWorld(L, t);
      if (!w) return null;
      const h = G.raycast(w, r.o, r.d, false);
      return h ? { dist: h.t, point: h.point, local: U.m4.point(U.m4.invert(mat), h.point) } : null;
    }
    if (L.type === 'shape' || L.type === 'text' || L.type === 'precomp') {
      let lp = null;
      if (L.is3D) {
        const o = [mat[12], mat[13], mat[14]], n = [mat[8], mat[9], mat[10]], den = r.d[0] * n[0] + r.d[1] * n[1] + r.d[2] * n[2];
        if (Math.abs(den) < 1e-9) return null;
        const tt = ((o[0] - r.o[0]) * n[0] + (o[1] - r.o[1]) * n[1] + (o[2] - r.o[2]) * n[2]) / den;
        if (tt <= 0) return null;
        lp = U.m4.point(U.m4.invert(mat), [r.o[0] + r.d[0] * tt, r.o[1] + r.d[1] * tt, r.o[2] + r.d[2] * tt]);
      } else lp = U.m4.point(U.m4.invert(mat), [cx, cy, 0]);
      const draws = L.type === 'precomp' ? [{ cnts: [P.flatten(P.rect(0, 0, M.comp(L.precomp.compId).width, M.comp(L.precomp.compId).height, 0), 1)], fill: { opacity: 100 } }] : C.layerDraws(L, t);
      for (const d of draws) {
        if (d.fill && d.fill.opacity > 0.5 && P.inCnts(d.cnts, lp[0], lp[1])) return { dist: L.is3D ? Math.hypot(r.o[0] - lp[0], r.o[1] - lp[1], r.o[2] - lp[2]) : 0, local: lp };
        if (d.stroke && d.stroke.opacity > 0.5 && P.distCnts(d.cnts, lp[0], lp[1]) < d.stroke.width / 2 + 4 / scale) return { dist: L.is3D ? Math.hypot(r.o[0] - lp[0], r.o[1] - lp[1], r.o[2] - lp[2]) : 0, local: lp };
      }
      return null;
    }
    if (L.type === 'null' || L.type === 'light' || L.type === 'camera') {
      const p = projL(L, [mat[12], mat[13], mat[14]]);
      if (p && Math.hypot(p[0] - sx, p[1] - sy) < 13 * dpr) return { dist: 0, gizmo: true };
    }
    return null;
  }
  function pick(sx, sy) {
    const comp = A.comp(), t = A.time, cp = toComp(sx, sy), r = ray(cp[0], cp[1]);
    let best = null, bestI = -1;
    for (let i = 0; i < comp.layers.length; i++) {
      const L = comp.layers[i];
      if (!L.visible || L.locked || !M.layerActive(L, t)) continue;
      const h = hitLayer(L, sx, sy, t, r);
      if (!h) continue;
      if (!L.is3D) { if (!best || bestI < 0 || i < bestI) { best = { L, h }; bestI = i; } if (bestI === i) break; }
      else if (!best || bestI < 0 || h.dist < best.h.dist) { best = { L, h }; bestI = i; }
    }
    return best;
  }
  // 路径节点 / 切线优先于图层框手柄（两者可能重合）
  const hitHandle = (sx, sy) => { let b = null, bd = 1e9; for (const h of editPts.concat(handles)) { const d = Math.hypot(h.x - sx, h.y - sy); if (d < h.r && d < bd) { bd = d; b = h; } } return b; };
  const evPos = (e) => { const r = ovc.getBoundingClientRect(); return [(e.clientX - r.left) * dpr, (e.clientY - r.top) * dpr]; };

  /* ================= 交互 ================= */
  function onDown(e) {
    UI.closeMenu();
    const [sx, sy] = evPos(e), comp = A.comp(), t = A.time;
    lastMouse = [sx, sy];
    if (e.button === 1 || A.tool === 'hand' || spaceDown) { drag = { type: 'pan', sx, sy, vx: A.view.x, vy: A.view.y }; ovc.setPointerCapture(e.pointerId); return; }
    if (e.button !== 0) return;
    const cp = toComp(sx, sy);
    if (A.tool === 'pen') { penDown(sx, sy, cp, e); return; }
    if (A.tool === 'rect' || A.tool === 'ellipse') { drag = { type: 'create', kind: A.tool, x0: cp[0], y0: cp[1] }; ovc.setPointerCapture(e.pointerId); return; }
    if (A.tool === 'text') { const L = A.addLayer('text', { position: [Math.round(cp[0]), Math.round(cp[1]), 0] }); A.emit('editText', L.id); return; }
    if (A.tool === 'pin') { pinDown(sx, sy, e); return; }
    const hd = hitHandle(sx, sy);
    if (hd) { startHandle(hd, sx, sy, e); return; }
    const pk = pick(sx, sy);
    if (!pk) { if (!e.shiftKey) A.select([]); return; }
    const L = pk.L;
    if (e.shiftKey) { const i = A.sel.indexOf(L.id); A.select(i >= 0 ? A.sel.filter((x) => x !== L.id) : A.sel.concat(L.id)); return; }
    if (A.sel.indexOf(L.id) < 0) A.selectLayer(L);
    if (A.tool === 'anchor') return;
    if (A.tool === 'rotate' || A.tool === 'scale') {
      const Sel = A.layer(), mat = M.layerMatrix(Sel, t), ap = projL(Sel, U.m4.point(mat, M.evalProp(Sel, 'transform.anchor', t)));
      A.begin();
      if (A.tool === 'rotate') drag = { type: 'rot', L: Sel, ap, a0: Math.atan2(sy - ap[1], sx - ap[0]), r0: M.evalProp(Sel, 'transform.rotation', t) };
      else { const b = localBox(Sel, t), c = projL(Sel, U.m4.point(mat, [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2])); drag = { type: 'scale', L: Sel, i: 0, c, d0: Math.max(4, Math.hypot(sx - c[0], sy - c[1])), s0: U.clone(M.evalProp(Sel, 'transform.scale', t)), dx: [sx - c[0], sy - c[1]] }; }
      ovc.setPointerCapture(e.pointerId);
      return;
    }
    // 平移
    A.begin();
    drag = { type: 'move', sx, sy, r0: ray(cp[0], cp[1]), items: A.layers().map((q) => ({ L: q, pos: U.clone(M.evalProp(q, 'transform.position', t)), w0: U.m4.point(M.layerMatrix(q, t), [0, 0, 0]) })), moved: false };
    ovc.setPointerCapture(e.pointerId);
  }
  function startHandle(hd, sx, sy, e) {
    const t = A.time, L = A.layer();
    if (!L) return;
    if (hd.kind === 'pin') { A.begin(); const mat = M.layerMatrix(L, t), wp = U.m4.point(mat, M.evalProp(L, 'geo.deform.pins.' + hd.i + '.position', t)); drag = { type: 'pin', L, i: hd.i, w0: wp, mat, inv: U.m4.invert(mat) }; }
    else if (hd.kind === 'mkey') { A.begin(); const pr = M.getProp(L, 'transform.position'); A.keySel = [{ id: L.id, path: 'transform.position', t: pr.keys[hd.i].t }]; A.emit('select'); drag = { type: 'mkey', L, pr, i: hd.i, sx, sy }; }
    else if (hd.kind === 'mhandle') { A.begin(); drag = { type: 'mhandle', L, pr: M.getProp(L, 'transform.position'), i: hd.i, which: hd.which, sx, sy }; }
    else if (hd.kind === 'p' || hd.kind === 'h') { const it = pathItem(L); if (!it) return; A.begin(); drag = { type: hd.kind === 'p' ? 'pt' : 'pth', L, it, i: hd.i, which: hd.which, path: P.clone(M.evalProp(L, it.path, t)) }; }
    else if (hd.kind === 'axis') { A.begin(); const mat = M.layerMatrix(L, t), w0 = [mat[12], mat[13], mat[14]], a = [mat[hd.i * 4], mat[hd.i * 4 + 1], mat[hd.i * 4 + 2]], l = Math.hypot(a[0], a[1], a[2]) || 1; drag = { type: 'axis', L, i: hd.i, w0, a: [a[0] / l, a[1] / l, a[2] / l], sx, sy, pos: U.clone(M.evalProp(L, 'transform.position', t)) }; }
    else if (hd.kind === 'anchor') { A.begin(); drag = { type: 'anchor', L, sx, sy, anc: U.clone(M.evalProp(L, 'transform.anchor', t)), pos: U.clone(M.evalProp(L, 'transform.position', t)) }; }
    else if (hd.kind === 'scale') {
      A.begin();
      const b = localBox(L, t), mat = M.layerMatrix(L, t), c = projL(L, U.m4.point(mat, [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2]));
      drag = { type: 'scale', L, i: hd.i, c, d0: Math.max(4, Math.hypot(sx - c[0], sy - c[1])), s0: U.clone(M.evalProp(L, 'transform.scale', t)), dx: [sx - c[0], sy - c[1]] };
    } else if (hd.kind === 'rot') {
      A.begin();
      const mat = M.layerMatrix(L, t), ap = projL(L, U.m4.point(mat, M.evalProp(L, 'transform.anchor', t)));
      drag = { type: 'rot', L, ap, a0: Math.atan2(sy - ap[1], sx - ap[0]), r0: M.evalProp(L, 'transform.rotation', t) };
    } else return;
    ovc.setPointerCapture(e.pointerId);
  }
  function onMove(e) {
    const [sx, sy] = evPos(e), t = A.time, cp = toComp(sx, sy);
    if (!drag) {
      if (pen && pen.drag) { penMove(sx, sy); return; }
      const hd = hitHandle(sx, sy);
      if (hd) { ovc.style.cursor = hd.kind === 'rot' ? 'alias' : hd.kind === 'scale' ? 'nwse-resize' : 'pointer'; hover = null; return; }
      const pk = A.tool === 'select' || A.tool === 'anchor' ? pick(sx, sy) : null;
      const id = pk ? pk.L.id : null;
      ovc.style.cursor = pk ? 'move' : A.tool === 'hand' ? 'grab' : 'default';
      if (id !== hover) { hover = id; A.requestRender(); }
      return;
    }
    const d = drag, L = d.L;
    if (d.type === 'pan') { A.view.x = d.vx - (sx - d.sx) / scale; A.view.y = d.vy - (sy - d.sy) / scale; A.emit('view'); return; }
    if (d.type === 'create') { d.rect = [Math.min(d.x0, cp[0]), Math.min(d.y0, cp[1]), Math.max(d.x0, cp[0]), Math.max(d.y0, cp[1])]; A.requestRender(); return; }
    if (d.type === 'move') {
      const dx = cp[0] - (d.sx - ox) / scale, dy = cp[1] - (d.sy - oy) / scale;
      if (!d.moved && Math.hypot(sx - d.sx, sy - d.sy) < 3 * dpr) return;
      d.moved = true;
      for (const it of d.items) {
        const q = it.L, pm = parentMat(q, t);
        let np;
        if (!q.is3D) {
          const a = U.m4.to2D(pm), inv = U.m4.inv2D(a);
          let ax = dx, ay = dy;
          if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) ay = 0; else ax = 0; }
          np = [it.pos[0] + inv[0] * ax + inv[2] * ay, it.pos[1] + inv[1] * ax + inv[3] * ay, it.pos[2] || 0];
        } else {
          // 三维：在过图层原点、正对相机的平面上拖动（按住 Shift 沿屏幕横 / 纵轴）；保持抓取点与原点的偏移
          const r = ray(cp[0], cp[1]);
          let n = cam.viewDir, axis = null;
          if (e.shiftKey) {
            const rx = cp[0] - (d.sx - ox) / scale, ry = cp[1] - (d.sy - oy) / scale;
            axis = Math.abs(rx) > Math.abs(ry) ? cam.right : [cam.view[4], cam.view[5], cam.view[6]];
            const k = axis[0] * cam.viewDir[0] + axis[1] * cam.viewDir[1] + axis[2] * cam.viewDir[2];
            n = [cam.viewDir[0] - k * axis[0], cam.viewDir[1] - k * axis[1], cam.viewDir[2] - k * axis[2]];
            const nl = Math.hypot(n[0], n[1], n[2]) || 1; n = [n[0] / nl, n[1] / nl, n[2] / nl];
          }
          const hit = (rr) => { const den = rr.d[0] * n[0] + rr.d[1] * n[1] + rr.d[2] * n[2]; if (Math.abs(den) < 1e-9) return null; const tt = ((it.w0[0] - rr.o[0]) * n[0] + (it.w0[1] - rr.o[1]) * n[1] + (it.w0[2] - rr.o[2]) * n[2]) / den; return [rr.o[0] + rr.d[0] * tt, rr.o[1] + rr.d[1] * tt, rr.o[2] + rr.d[2] * tt]; };
          const a = hit(d.r0), b = hit(r);
          if (!a || !b) continue;
          let ddx = b[0] - a[0], ddy = b[1] - a[1], ddz = b[2] - a[2];
          if (axis) { const l = ddx * axis[0] + ddy * axis[1] + ddz * axis[2]; ddx = axis[0] * l; ddy = axis[1] * l; ddz = axis[2] * l; }
          np = U.m4.point(U.m4.invert(pm), [it.w0[0] + ddx, it.w0[1] + ddy, it.w0[2] + ddz]);
        }
        A.setPropQuiet(q, 'transform.position', np);
      }
      A.changed('drag');
      return;
    }
    if (d.type === 'axis') {
      const p0 = project(d.w0), p1 = project([d.w0[0] + d.a[0] * 100, d.w0[1] + d.a[1] * 100, d.w0[2] + d.a[2] * 100]);
      if (!p0 || !p1) return;
      const ux = p1[0] - p0[0], uy = p1[1] - p0[1], ul = Math.hypot(ux, uy) || 1, k = (((sx - d.sx) * ux + (sy - d.sy) * uy) / ul) * (100 / ul);
      const pw = [d.w0[0] + d.a[0] * k, d.w0[1] + d.a[1] * k, d.w0[2] + d.a[2] * k];
      A.setPropQuiet(L, 'transform.position', U.m4.point(U.m4.invert(parentMat(L, t)), pw));
      A.changed('drag');
      return;
    }
    if (d.type === 'scale') {
      const dx = sx - d.c[0], dy = sy - d.c[1];
      let f;
      if (L.is3D) f = Math.hypot(dx, dy) / d.d0;
      else {
        let fx = d.dx[0] ? dx / d.dx[0] : 1, fy = d.dx[1] ? dy / d.dx[1] : 1;
        if (d.i < 4) { if (e.shiftKey) { f = Math.max(Math.abs(fx), Math.abs(fy)); fx = Math.sign(fx || 1) * f; fy = Math.sign(fy || 1) * f; } }
        else if (d.i === 0 || d.i === 2) { fy = 1; if (e.shiftKey) fx = Math.sign(fx || 1) * Math.abs(fx); }
        else { fx = 1; }
        f = [Math.max(0.01, fx), Math.max(0.01, fy), 1];
      }
      const s = Array.isArray(f) ? [d.s0[0] * f[0], d.s0[1] * f[1], d.s0[2]] : [d.s0[0] * f, d.s0[1] * f, d.s0[2] * f];
      A.setPropQuiet(L, 'transform.scale', s);
      A.changed('drag');
      return;
    }
    if (d.type === 'rot') {
      const a = Math.atan2(sy - d.ap[1], sx - d.ap[0]);
      let r = d.r0 + ((a - d.a0) * 180) / Math.PI;
      if (e.shiftKey) r = Math.round(r / 15) * 15;
      A.setPropQuiet(L, 'transform.rotation', r);
      A.changed('drag');
      return;
    }
    if (d.type === 'anchor') {
      const l0 = localAt(L, d.sx, d.sy, t), l1 = localAt(L, sx, sy, t);
      const na = [d.anc[0] + l1[0] - l0[0], d.anc[1] + l1[1] - l0[1], d.anc[2] || 0];
      // 位置补偿：使画面上的内容不动
      const loc = M.localMatrix(L, t), dl = [na[0] - d.anc[0], na[1] - d.anc[1], 0];
      const dp = [loc[0] * dl[0] + loc[4] * dl[1], loc[1] * dl[0] + loc[5] * dl[1], loc[2] * dl[0] + loc[6] * dl[1]];
      A.setPropQuiet(L, 'transform.anchor', na);
      A.setPropQuiet(L, 'transform.position', [d.pos[0] + dp[0], d.pos[1] + dp[1], d.pos[2]]);
      A.changed('drag');
      return;
    }
    if (d.type === 'pin') {
      const r = ray(cp[0], cp[1]), n = cam.viewDir, den = r.d[0] * n[0] + r.d[1] * n[1] + r.d[2] * n[2];
      if (Math.abs(den) < 1e-9) return;
      const tt = ((d.w0[0] - r.o[0]) * n[0] + (d.w0[1] - r.o[1]) * n[1] + (d.w0[2] - r.o[2]) * n[2]) / den;
      A.setPropQuiet(L, 'geo.deform.pins.' + d.i + '.position', U.m4.point(d.inv, [r.o[0] + r.d[0] * tt, r.o[1] + r.d[1] * tt, r.o[2] + r.d[2] * tt]));
      A.changed('drag');
      return;
    }
    if (d.type === 'mkey') {
      const pm = parentMat(L, t);
      let np;
      if (!L.is3D) { const a = U.m4.to2D(pm), inv = U.m4.inv2D(a), dx = cp[0] - (d.sx - ox) / scale, dy = cp[1] - (d.sy - oy) / scale, v = d.pr.keys[d.i].v; np = [v[0] + inv[0] * dx + inv[2] * dy, v[1] + inv[1] * dx + inv[3] * dy, v[2] || 0]; }
      else { const r = ray(cp[0], cp[1]), n = cam.viewDir, den = r.d[0] * n[0] + r.d[1] * n[1] + r.d[2] * n[2], w0 = U.m4.point(pm, d.pr.keys[d.i].v), tt = ((w0[0] - r.o[0]) * n[0] + (w0[1] - r.o[1]) * n[1] + (w0[2] - r.o[2]) * n[2]) / den; np = U.m4.point(U.m4.invert(pm), [r.o[0] + r.d[0] * tt, r.o[1] + r.d[1] * tt, r.o[2] + r.d[2] * tt]); }
      d.pr.keys[d.i].v = np;
      A.changed('drag');
      return;
    }
    if (d.type === 'mhandle') {
      const pm = parentMat(L, t), inv = U.m4.invert(pm);
      let np;
      if (!L.is3D) np = U.m4.point(inv, [cp[0], cp[1], 0]);
      else { const r = ray(cp[0], cp[1]), n = cam.viewDir, den = r.d[0] * n[0] + r.d[1] * n[1] + r.d[2] * n[2], k = d.pr.keys[d.i], w0 = U.m4.point(pm, k.v), tt = ((w0[0] - r.o[0]) * n[0] + (w0[1] - r.o[1]) * n[1] + (w0[2] - r.o[2]) * n[2]) / den; np = U.m4.point(inv, [r.o[0] + r.d[0] * tt, r.o[1] + r.d[1] * tt, r.o[2] + r.d[2] * tt]); }
      const k = d.pr.keys[d.i];
      if (d.which === 'out') { k.hout = np; if (!e.altKey) k.hin = [2 * k.v[0] - np[0], 2 * k.v[1] - np[1], 2 * (k.v[2] || 0) - np[2]]; }
      else { k.hin = np; if (!e.altKey) k.hout = [2 * k.v[0] - np[0], 2 * k.v[1] - np[1], 2 * (k.v[2] || 0) - np[2]]; }
      k.sp = 'bezier';
      A.changed('drag');
      return;
    }
    if (d.type === 'pt' || d.type === 'pth') {
      const lp = localAt(L, sx, sy, t);
      if (d.type === 'pt') P.setPt(d.path, d.i, lp[0], lp[1]);
      else {
        P.setHandle(d.path, d.i, d.which, lp[0], lp[1]);
        if (!e.altKey) { const o = d.i * 6, oo = d.which === 'in' ? 4 : 2; d.path.pts[oo] = 2 * d.path.pts[o] - lp[0]; d.path.pts[oo + 1] = 2 * d.path.pts[o + 1] - lp[1]; }
      }
      writePath(L, d.it, d.path);
      A.changed('drag');
    }
  }
  function writePath(L, it, path) {
    const pr = M.getProp(L, it.path);
    if (pr.keys) M.setKey(pr, A.snapT(A.time), P.clone(path)); else pr.v = P.clone(path);
  }
  function onUp(e) {
    if (pen && pen.drag) { pen.drag = false; A.requestRender(); return; }
    if (!drag) return;
    const d = drag;
    drag = null;
    try { ovc.releasePointerCapture(e.pointerId); } catch (err) { /* 已释放 */ }
    if (d.type === 'pan') return;
    if (d.type === 'create') {
      const r = d.rect || [d.x0, d.y0, d.x0 + 1, d.y0 + 1], w = Math.max(4, r[2] - r[0]), h = Math.max(4, r[3] - r[1]);
      A.addLayer('shape', { shapeType: d.kind, size: [Math.round(w), Math.round(h)], position: [Math.round((r[0] + r[2]) / 2), Math.round((r[1] + r[3]) / 2), 0] });
      A.tool = 'select'; A.emit('tool');
      return;
    }
    if (d.type === 'move' && !d.moved) { M.abort(); return; }
    A.commit({ move: '移动图层', axis: '沿轴移动', scale: '缩放图层', rot: '旋转图层', anchor: '移动锚点', pin: '移动图钉', mkey: '编辑运动路径', mhandle: '编辑空间手柄', pt: '编辑路径节点', pth: '编辑切线' }[d.type] || '编辑');
  }
  function onDbl(e) {
    const [sx, sy] = evPos(e);
    if (pen) { finishPen(); return; }
    const hd = hitHandle(sx, sy);
    if (hd && hd.kind === 'mkey') { const L = A.layer(), pr = L && M.getProp(L, 'transform.position'); if (pr) { A.begin(); const k = pr.keys[hd.i]; k.sp = k.sp === 'bezier' ? 'linear' : 'bezier'; k.hin = k.hout = null; A.commit('切换空间插值'); } return; }
    if (hd && hd.kind === 'p') { const L = A.layer(), it = pathItem(L); if (L && it) { A.begin(); const path = P.clone(M.evalProp(L, it.path, A.time)), o = hd.i * 6; if (Math.abs(path.pts[o + 2] - path.pts[o]) + Math.abs(path.pts[o + 3] - path.pts[o + 1]) > 1e-6) { path.pts[o + 2] = path.pts[o]; path.pts[o + 3] = path.pts[o + 1]; path.pts[o + 4] = path.pts[o]; path.pts[o + 5] = path.pts[o + 1]; } else { const n = P.count(path), a = P.pt(path, (hd.i - 1 + n) % n), b = P.pt(path, (hd.i + 1) % n); path.pts[o + 2] = path.pts[o] + (a[0] - path.pts[o]) / 3; path.pts[o + 3] = path.pts[o + 1] + (a[1] - path.pts[o + 1]) / 3; path.pts[o + 4] = path.pts[o] + (b[0] - path.pts[o]) / 3; path.pts[o + 5] = path.pts[o + 1] + (b[1] - path.pts[o + 1]) / 3; } writePath(L, it, path); A.commit('切换节点类型'); } return; }
    const pk = pick(sx, sy);
    if (!pk) return;
    const L = pk.L;
    if (L.type === 'text') { A.selectLayer(L); A.emit('editText', L.id); }
    else if (L.type === 'shape') { A.selectLayer(L); const it = L.shape.contents.find((q) => q.kind === 'path' && q.type === 'bezier'); if (it) { A.pathEdit = it.id; A.requestRender(); } }
    else if (L.type === 'geo' && L.geo.deform.pins.length) A.tool = 'pin', A.emit('tool');
  }
  function onWheel(e) {
    e.preventDefault();
    const [sx, sy] = evPos(e);
    if (e.ctrlKey || !e.shiftKey) CV.zoomAt(sx, sy, Math.exp(-e.deltaY * 0.0015));
    else { A.view.x += (e.deltaY + e.deltaX) / scale; A.emit('view'); }
  }
  function onCtx(e) {
    e.preventDefault();
    const [sx, sy] = evPos(e), pk = pick(sx, sy);
    if (pk && A.sel.indexOf(pk.L.id) < 0) A.selectLayer(pk.L);
    const L = A.layer(), items = [];
    if (L) {
      items.push({ head: L.name });
      if (L.type === 'shape') { const it = L.shape.contents.find((q) => q.kind === 'path' && q.type === 'bezier'); if (it) items.push({ label: A.pathEdit ? '完成路径编辑' : '编辑路径（节点与切线）', run: () => { A.pathEdit = A.pathEdit ? null : it.id; A.requestRender(); } }); }
      if (L.type === 'text') items.push({ label: '转换为形状（字形轮廓）', run: () => A.textToShape(L) });
      if (L.type === 'shape') items.push({ label: '转换为三维实体', run: () => A.shapeToGeo(L) });
      if (L.type === 'geo' && L.geo.source.type !== 'nodes') items.push({ label: '用节点图编辑几何', run: () => A.geoToNodes(L) });
      items.push({ label: '复制图层', kbd: 'Ctrl+D', run: A.duplicateLayers }, { label: '删除图层', kbd: 'Delete', run: A.deleteLayers }, { label: '预合成', kbd: 'Ctrl+Shift+C', run: A.precomp }, { sep: 1 });
      const c = A.comp();
      items.push({ label: '设为父级 ▸', head: '父级' });
      items.push({ label: '（无父级）', run: () => A.setParent(L, null) });
      for (const q of c.layers) if (q !== L && !A.isAncestor(L, q.id)) items.push({ label: '　' + q.name, run: () => A.setParent(L, q.id) });
    } else items.push({ label: '新建形状图层', run: () => A.addLayer('shape') }, { label: '新建文字图层', run: () => A.addLayer('text') }, { label: '新建三维几何', run: () => A.addLayer('geo') }, { label: '适应窗口', kbd: 'Ctrl+0', run: CV.fit });
    UI.menu(items, e.clientX, e.clientY);
  }

  /* ---------- 钢笔工具 ---------- */
  function penPath() {
    const pts = [];
    for (const q of pen.pts) pts.push(q.x, q.y, q.ix, q.iy, q.ox, q.oy);
    return P.make(pts, pen.closed);
  }
  function penDown(sx, sy, cp, e) {
    // 路径编辑状态下，按在已有的节点或切线上：直接拖动它（与 AE 的钢笔工具一致）
    if (!pen && A.pathEdit) { const hd = hitHandle(sx, sy); if (hd && (hd.kind === 'p' || hd.kind === 'h')) { startHandle(hd, sx, sy, e); return; } }
    if (!pen) {
      // 所选图层已有路径时另建图层，避免覆盖原有内容
      let L = A.layer();
      if (!L || L.type !== 'shape' || L.shape.contents.some((q) => q.kind === 'path')) L = A.addLayer('shape', { shapeType: 'rect', size: [0, 0], color: [0.9, 0.5, 0.2, 1] });
      L.shape.contents = L.shape.contents.filter((q) => q.kind !== 'path');
      pen = { L, pts: [], closed: false };
    }
    pen.mat = M.layerMatrix(pen.L, A.time);
    const lp = localAt(pen.L, sx, sy, A.time);
    if (pen.pts.length > 1) { const f = projL(pen.L, U.m4.point(pen.mat, [pen.pts[0].x, pen.pts[0].y, 0])); if (f && Math.hypot(f[0] - sx, f[1] - sy) < 9 * dpr) { pen.closed = true; finishPen(); return; } }
    pen.pts.push({ x: lp[0], y: lp[1], ix: lp[0], iy: lp[1], ox: lp[0], oy: lp[1] });
    pen.drag = true; pen.last = lp;
    ovc.setPointerCapture(e.pointerId);
    A.requestRender();
  }
  function penMove(sx, sy) {
    const lp = localAt(pen.L, sx, sy, A.time), q = pen.pts[pen.pts.length - 1];
    q.ox = lp[0]; q.oy = lp[1]; q.ix = 2 * q.x - lp[0]; q.iy = 2 * q.y - lp[1];
    A.requestRender();
  }
  function finishPen() {
    if (!pen) return;
    const p = pen, path = penPath();
    pen = null;
    if (P.count(path) < 2) { A.requestRender(); return; }
    A.edit('绘制路径', () => {
      const it = M.newShapeItem('path', { name: '路径 ' + (p.L.shape.contents.filter((q) => q.kind === 'path').length + 1), type: 'bezier', path });
      p.L.shape.contents.splice(0, 0, it);
      if (!p.L.shape.contents.some((q) => q.kind === 'fill' || q.kind === 'stroke')) p.L.shape.contents.push(M.newShapeItem('fill', { color: [0.9, 0.5, 0.2, 1] }));
    });
    A.pathEdit = p.L.shape.contents[0].id;
    A.emit('project');
  }
  CV.finishPen = finishPen;
  CV.cancelPen = () => { pen = null; A.requestRender(); };
  CV.isPen = () => !!pen;

  /* ---------- 图钉工具 ---------- */
  function pinDown(sx, sy, e) {
    // 按在已有的图钉上：直接拖动它（与 AE 的木偶图钉工具一致），否则在该处新增一个图钉
    const hd = hitHandle(sx, sy), S = A.layer();
    if (hd && hd.kind === 'pin' && S && S.type === 'geo') { startHandle(hd, sx, sy, e); return; }
    const pk = pick(sx, sy);
    if (!pk || pk.L.type !== 'geo') { UI.toast('图钉工具：请点击一个三维几何图层'); return; }
    const L = pk.L;
    A.selectLayer(L);
    A.edit('添加图钉', () => { const pin = M.newPin(pk.h.local, 160); pin.name = '图钉 ' + (L.geo.deform.pins.length + 1); L.geo.deform.pins.push(pin); });
    A.emit('project');
  }

  A.on('keys', () => A.requestRender());
  A.on('propsel', () => A.requestRender());
  CV.pick = pick; CV.project = project; CV.toScreen = S; CV.scale = () => scale; CV.info = () => ({ W, H, scale, ox, oy, dpr });
  A.on('project', () => { if (pen && !M.findLayer(A.comp(), pen.L.id)) pen = null; });
})();
