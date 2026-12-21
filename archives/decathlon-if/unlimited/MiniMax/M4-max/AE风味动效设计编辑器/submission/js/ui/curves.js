/* 曲线视图：值曲线与速度曲线（位置为沿运动路径的实际速度），关键帧与贝塞尔手柄可拖动；表达式属性显示最终求值曲线 */
(function () {
  'use strict';
  const AE = window.AE, M = AE.Model, U = AE.U, A = AE.App, UI = AE.UI, el = UI.el;
  const CV = (AE.Curves = {});
  let body, canvas, ctx, bar, legend, mode = 'value', dpr = 1, W = 1, H = 1;
  let view = { t0: 0, t1: 15, auto: true }, hits = [], drag = null, compSel = -1;
  const COLORS = ['#ff9a3c', '#5dd08a', '#5d9bff', '#e07be0', '#ffd24a', '#7fe0e0'];
  const PADL = 44, PADR = 10, PADT = 8, PADB = 18;

  CV.init = () => {
    body = document.getElementById('curves-body');
    body.textContent = '';
    bar = el('div', { class: 'curve-bar' });
    const mb = UI.select({ options: [['value', '值曲线'], ['speed', '速度曲线']], value: mode, onChange: (v) => { mode = v; draw(); } });
    const fit = el('button', { class: 'mini', text: '适应', title: '时间范围适应关键帧', onclick: () => { view.auto = true; draw(); } });
    legend = el('span', { class: 'curve-legend' });
    bar.append(mb, fit, legend);
    canvas = el('canvas', { class: 'curve-canvas' });
    body.append(bar, canvas);
    ctx = canvas.getContext('2d');
    canvas.addEventListener('pointerdown', onDown); canvas.addEventListener('pointermove', onMove); canvas.addEventListener('pointerup', onUp); canvas.addEventListener('wheel', onWheel, { passive: false }); canvas.addEventListener('dblclick', onDbl);
    new ResizeObserver(() => { size(); draw(); }).observe(canvas);
    A.on('select', () => { view.auto = true; draw(); }); A.on('propsel', () => { view.auto = true; draw(); }); A.on('keys', draw); A.on('change', draw); A.on('time', draw);
    size(); draw();
  };
  function size() { dpr = Math.min(2, window.devicePixelRatio || 1); const r = canvas.getBoundingClientRect(); W = Math.max(2, r.width); H = Math.max(2, r.height); canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
  // 当前显示的属性：曲线视图选中的属性，否则取所选图层的位置（带关键帧时）
  function activeProps() {
    const out = [];
    for (const q of A.propSel) { const L = M.findLayer(A.comp(), q.id), pr = L && M.getProp(L, q.path); if (pr) out.push({ L, path: q.path, pr, label: AE.Props.label(L, q.path) }); }
    if (!out.length) for (const L of A.layers()) {
      const pr = M.getProp(L, 'transform.position');
      if (pr && (pr.keys || pr.exprOn)) out.push({ L, path: 'transform.position', pr, label: '位置' });
      else for (const p of AE.Props.timelineProps(L)) { const q = M.getProp(L, p.path); if (q && q.keys && q.keys.length > 1) { out.push({ L, path: p.path, pr: q, label: p.label }); break; } }
      if (out.length) break;
    }
    return out;
  }
  const comps = (pr) => (pr.type === 'vec2' ? 2 : pr.type === 'vec3' || pr.type === 'color' ? 3 : 1);
  const val = (v, c) => (typeof v === 'number' ? v : v[c]);
  const speedY = (keys, i, out, dt, dv, c) => {
    const k = keys[i], sp = out ? k.so : k.si;
    if (typeof sp === 'number') return dv > 1e-9 ? U.clamp((sp * dt) / dv, 0, 1) : 0;
    const n = keys.length;
    if (out ? i === 0 : i === n - 1) return 0;
    const a = keys[i - 1], b = keys[i + 1], d0 = val(k.v, c) - val(a.v, c), d1 = val(b.v, c) - val(k.v, c);
    if (d0 * d1 <= 0 || dv <= 1e-9) return 0;
    return U.clamp(((val(b.v, c) - val(a.v, c)) / (b.t - a.t)) * dt / dv, 0, 1);
  };
  const speedAt = (q, t) => {
    const h = 1 / 240, a = M.evalProp(q.L, q.path, Math.max(0, t - h)), b = M.evalProp(q.L, q.path, t + h), dt = Math.min(t, h) + h || 1;
    if (typeof a === 'number') return (b - a) / dt;
    let s = 0;
    for (let c = 0; c < a.length; c++) s += (b[c] - a[c]) * (b[c] - a[c]);
    return Math.sqrt(s) / dt;
  };
  let cur = null;
  function draw() {
    if (!ctx) return;
    const c = A.comp(), props = activeProps();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    legend.textContent = '';
    hits = [];
    if (!props.length) { ctx.fillStyle = '#5d6470'; ctx.font = '12px "Microsoft YaHei UI",sans-serif'; ctx.textAlign = 'center'; ctx.fillText('在时间轴展开图层并点击属性，或选中带位置关键帧的图层', W / 2, H / 2); ctx.textAlign = 'left'; cur = null; return; }
    // 时间范围
    if (view.auto) {
      let t0 = Infinity, t1 = -Infinity;
      for (const q of props) { const ks = q.pr.keys; if (ks && ks.length) { t0 = Math.min(t0, ks[0].t); t1 = Math.max(t1, ks[ks.length - 1].t); } if (q.pr.exprOn) { t0 = Math.min(t0, 0); t1 = Math.max(t1, c.duration); } }
      if (!isFinite(t0)) { t0 = 0; t1 = c.duration; }
      const pad = Math.max(0.2, (t1 - t0) * 0.08);
      view.t0 = Math.max(0, t0 - pad); view.t1 = Math.min(c.duration, t1 + pad);
      if (view.t1 - view.t0 < 0.2) view.t1 = view.t0 + 0.2;
    }
    const pw = W - PADL - PADR, ph = H - PADT - PADB, t0 = view.t0, t1 = view.t1;
    const X = (t) => PADL + ((t - t0) / (t1 - t0)) * pw;
    // 取样
    const series = [];
    let lo = Infinity, hi = -Infinity;
    const n = Math.max(8, Math.round(pw));
    props.forEach((q, qi) => {
      const nc = mode === 'speed' ? 1 : comps(q.pr);
      for (let ci = 0; ci < nc; ci++) {
        const pts = new Float32Array(n + 1);
        for (let i = 0; i <= n; i++) {
          const t = t0 + ((t1 - t0) * i) / n;
          const v = mode === 'speed' ? speedAt(q, t) : val(M.evalProp(q.L, q.path, t), ci);
          pts[i] = typeof v === 'number' && isFinite(v) ? v : 0;
          if (pts[i] < lo) lo = pts[i]; if (pts[i] > hi) hi = pts[i];
        }
        series.push({ q, ci, pts, color: COLORS[(qi * 3 + ci) % COLORS.length] });
      }
    });
    if (!isFinite(lo)) { lo = 0; hi = 1; }
    if (hi - lo < 1e-6) { hi = lo + 1; lo -= 1; }
    const m = (hi - lo) * 0.12; lo -= m; hi += m;
    const Y = (v) => PADT + (1 - (v - lo) / (hi - lo)) * ph;
    cur = { X, Y, t0, t1, lo, hi, props, pw, ph };
    // 网格
    ctx.font = '10px Consolas,monospace'; ctx.lineWidth = 1;
    const steps = [1 / c.fps, 2 / c.fps, 5 / c.fps, 0.1, 0.25, 0.5, 1, 2, 5, 10];
    let step = steps[steps.length - 1];
    for (const s of steps) if (((t1 - t0) * s) / (t1 - t0) >= 0 && s * (pw / (t1 - t0)) >= 56) { step = s; break; }
    ctx.strokeStyle = '#2c313a'; ctx.fillStyle = '#7c8494';
    for (let t = Math.ceil(t0 / step) * step; t <= t1 + 1e-9; t += step) { const x = Math.round(X(t)) + 0.5; ctx.beginPath(); ctx.moveTo(x, PADT); ctx.lineTo(x, PADT + ph); ctx.stroke(); ctx.fillText(step < 1 ? U.timecode(t, c.fps) : Math.round(t) + 's', x + 2, H - 5); }
    const vstep = niceStep((hi - lo) / 5);
    for (let v = Math.ceil(lo / vstep) * vstep; v <= hi; v += vstep) { const y = Math.round(Y(v)) + 0.5; ctx.strokeStyle = Math.abs(v) < 1e-9 ? '#4a5160' : '#2c313a'; ctx.beginPath(); ctx.moveTo(PADL, y); ctx.lineTo(PADL + pw, y); ctx.stroke(); ctx.fillStyle = '#7c8494'; ctx.fillText(U.fmt(v, vstep < 0.1 ? 2 : vstep < 1 ? 1 : 0), 3, y + 3); }
    // 曲线
    for (const s of series) {
      const dim = compSel >= 0 && s.ci !== compSel && mode === 'value';
      ctx.strokeStyle = s.color; ctx.globalAlpha = dim ? 0.25 : 1; ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let i = 0; i <= n; i++) { const x = PADL + (i / n) * pw, y = Y(s.pts[i]); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    // 图例
    series.forEach((s) => {
      const dim = compSel >= 0 && s.ci !== compSel && mode === 'value';
      const chip = el('span', { style: { marginRight: '8px', cursor: 'pointer', opacity: dim ? 0.4 : 1 }, title: '点击只看这一条 / 再次点击恢复', onclick: () => { compSel = compSel === s.ci ? -1 : s.ci; draw(); } });
      chip.appendChild(el('i', { style: { background: s.color } }));
      chip.appendChild(document.createTextNode(s.q.label + (mode === 'value' && comps(s.q.pr) > 1 ? ' ' + 'XYZ'[s.ci] : '')));
      legend.appendChild(chip);
    });
    // 关键帧与手柄
    const cc = compSel >= 0 ? compSel : 0;
    props.forEach((q, qi) => {
      const ks = q.pr.keys;
      if (!ks || !ks.length || mode !== 'value') return;
      const nc = comps(q.pr), drawC = Math.min(cc, nc - 1);
      ks.forEach((k, i) => {
        const x = X(k.t), y = Y(val(k.v, drawC)), sel = A.keySel.some((s) => s.id === q.L.id && s.path === q.path && Math.abs(s.t - k.t) < 1e-4);
        ctx.fillStyle = sel ? '#ffd24a' : '#e8ebf0'; ctx.strokeStyle = '#0e0f12';
        ctx.beginPath(); ctx.rect(x - 3.5, y - 3.5, 7, 7); ctx.fill(); ctx.stroke();
        hits.push({ x, y, kind: 'key', q, i, c: drawC, r: 8 });
        if (!sel) return;
        // 贝塞尔手柄（进入 / 离开）
        const seg = (j, out) => {
          if (j < 0 || j >= ks.length - 1) return;
          const k0 = ks[j], k1 = ks[j + 1], dt = k1.t - k0.t, dv = val(k1.v, drawC) - val(k0.v, drawC);
          if (k0.to === 'hold') return;
          const l0 = k0.to === 'linear', l1 = k1.ti === 'linear';
          const x1 = l0 ? 0 : U.clamp(k0.io, 0.001, 0.999), y1 = l0 ? 0 : speedY(ks, j, true, dt, dv, drawC);
          const x2 = l1 ? 1 : 1 - U.clamp(k1.ii, 0.001, 0.999), y2 = l1 ? 1 : 1 - speedY(ks, j + 1, false, dt, dv, drawC);
          const hx = X(k0.t + x1 * dt), hy = Y(val(k0.v, drawC) + y1 * dv), gx = X(k0.t + x2 * dt), gy = Y(val(k0.v, drawC) + y2 * dv);
          ctx.strokeStyle = '#ffd24a'; ctx.fillStyle = '#ffd24a'; ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(X(k0.t), Y(val(k0.v, drawC))); ctx.lineTo(hx, hy); ctx.moveTo(X(k1.t), Y(val(k1.v, drawC))); ctx.lineTo(gx, gy); ctx.stroke();
          for (const h of [[hx, hy, 'out', j], [gx, gy, 'in', j]]) { ctx.beginPath(); ctx.arc(h[0], h[1], 3.5, 0, 7); ctx.fill(); hits.push({ x: h[0], y: h[1], kind: h[2], q, i: h[3], c: drawC, r: 8 }); }
        };
        seg(i - 1, false); seg(i, true);
      });
    });
    // 播放头
    if (A.time >= t0 && A.time <= t1) { ctx.strokeStyle = '#ff7a1a'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(Math.round(X(A.time)) + 0.5, 0); ctx.lineTo(Math.round(X(A.time)) + 0.5, H); ctx.stroke(); }
  }
  function niceStep(x) { const p = Math.pow(10, Math.floor(Math.log10(Math.abs(x) || 1))), f = x / p; return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * p; }
  const pos = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  function onDown(e) {
    const [x, y] = pos(e);
    let best = null, bd = 1e9;
    for (const h of hits) { const d = Math.hypot(h.x - x, h.y - y); if (d < h.r && d < bd) { bd = d; best = h; } }
    if (best) {
      const q = best.q, k = q.pr.keys[best.i];
      if (best.kind === 'key') {
        if (!A.keySel.some((s) => s.id === q.L.id && s.path === q.path && Math.abs(s.t - k.t) < 1e-4)) { A.keySel = e.shiftKey ? A.keySel.concat([{ id: q.L.id, path: q.path, t: k.t }]) : [{ id: q.L.id, path: q.path, t: k.t }]; A.emit('keys'); }
        A.begin();
        // 记录关键帧对象与抓取偏移：拖动中关键帧重新排序后仍作用于同一个关键帧；拖动期间固定视图范围，避免曲线随拖动缩放
        const y0 = cur.Y(val(k.v, best.c));
        drag = { type: 'key', h: best, k, sx: x, sy: y, t0: k.t, v0: U.clone(k.v), dt: k.t - (cur.t0 + ((x - PADL) / cur.pw) * (cur.t1 - cur.t0)), oy: y - y0, y0, selIdx: A.keySel.findIndex((s) => s.id === q.L.id && s.path === q.path && Math.abs(s.t - k.t) < 1e-4), view: { t0: cur.t0, t1: cur.t1, lo: cur.lo, hi: cur.hi, pw: cur.pw, ph: cur.ph } };
        view.auto = false;
      } else { A.begin(); drag = { type: 'handle', h: best, view: { t0: cur.t0, t1: cur.t1, lo: cur.lo, hi: cur.hi, pw: cur.pw, ph: cur.ph } }; view.auto = false; }
      canvas.setPointerCapture(e.pointerId);
      return;
    }
    if (x > PADL) { const t = cur.t0 + ((x - PADL) / cur.pw) * (cur.t1 - cur.t0); A.setTime(A.snapT(t)); }
    drag = { type: 'pan', sx: x, t0: cur.t0, t1: cur.t1 };
    canvas.setPointerCapture(e.pointerId);
  }
  function onMove(e) {
    if (!drag || !cur) return;
    const [x, y] = pos(e), h = drag.h;
    if (drag.type === 'pan') { const dt = ((x - drag.sx) / cur.pw) * (drag.t1 - drag.t0); view.auto = false; view.t0 = Math.max(0, drag.t0 - dt); view.t1 = Math.min(A.comp().duration, drag.t1 - dt); draw(); return; }
    const q = h.q, ks = q.pr.keys, k = drag.type === 'key' ? drag.k : ks[h.i], vw = drag.view || cur;
    if (drag.type === 'key') {
      const t = U.clamp(A.snapT(vw.t0 + ((x - PADL) / vw.pw) * (vw.t1 - vw.t0) + drag.dt), 0, A.comp().duration);
      k.t = t;
      const sc = (vw.hi - vw.lo) / vw.ph, dy = y - drag.oy - drag.y0;
      if (typeof drag.v0 === 'number') k.v = drag.v0 - dy * sc;
      else if (h.c >= 0 && e.altKey) { const nv = k.v.slice(); nv[h.c] = drag.v0[h.c] - dy * sc; k.v = nv; }
      M.sortKeys(q.pr);
      if (drag.selIdx >= 0) A.keySel[drag.selIdx] = { id: q.L.id, path: q.path, t: k.t };
      A.changed('drag');
      return;
    }
    // 手柄：out 属于关键帧 i（离开），in 属于关键帧 i+1（进入）
    const j = h.kind === 'out' ? h.i : h.i, k0 = ks[j], k1 = ks[j + 1];
    if (!k0 || !k1) return;
    const dt = k1.t - k0.t, v0 = val(k0.v, h.c), v1 = val(k1.v, h.c), t = vw.t0 + ((x - PADL) / vw.pw) * (vw.t1 - vw.t0), v = vw.lo + (1 - (y - PADT) / vw.ph) * (vw.hi - vw.lo);
    if (h.kind === 'out') { k0.to = 'bezier'; k0.io = U.clamp((t - k0.t) / dt, 0.01, 0.99); k0.so = Math.max(0, (v - v0) / dt); }
    else { k1.ti = 'bezier'; k1.ii = U.clamp(1 - (t - k0.t) / dt, 0.01, 0.99); k1.si = Math.max(0, (v1 - v) / dt); }
    A.changed('drag');
  }
  function onUp(e) {
    if (!drag) return;
    const d = drag;
    drag = null;
    try { canvas.releasePointerCapture(e.pointerId); } catch (err) { /* 已释放 */ }
    if (d.type !== 'pan') { A.commit(d.type === 'key' ? '编辑关键帧' : '编辑曲线手柄'); A.emit('keys'); }
  }
  function onWheel(e) {
    e.preventDefault();
    if (!cur) return;
    const [x] = pos(e), f = Math.exp(e.deltaY * 0.0015), t = cur.t0 + ((x - PADL) / cur.pw) * (cur.t1 - cur.t0);
    view.auto = false;
    view.t0 = Math.max(0, t - (t - cur.t0) * f); view.t1 = Math.min(A.comp().duration, t + (cur.t1 - t) * f);
    draw();
  }
  function onDbl(e) {
    const [x, y] = pos(e);
    for (const h of hits) if (h.kind === 'key' && Math.hypot(h.x - x, h.y - y) < h.r) { const k = h.q.pr.keys[h.i]; A.edit('切换插值', () => { const lin = k.ti === 'linear' && k.to === 'linear'; k.ti = k.to = lin ? 'bezier' : 'linear'; if (lin) { k.ii = k.io = 1 / 3; k.si = k.so = null; } }); A.emit('keys'); return; }
  }
})();
