/* 曲线视图：值曲线 / 速度曲线；关键帧与手柄可拖动；表达式属性显示最终求值曲线 */
(function () {
  'use strict';
  const FM = window.FM, U = FM.U, M = FM.M, A = FM.A, E = FM.E, D = FM.DOM, P = FM.Props, TL = FM.Timeline;
  const CV = FM.Curve = {};
  let root, cv, c, mode = 'value', W = 600, H = 220, dpr = 1;
  const ML = 46, MR = 12, MT = 10, MB = 20;
  const COLS = ['#ff7a1a', '#4da3ff', '#3ddc97', '#c77dff'];
  let vmin = 0, vmax = 1, props = [], hits = [];

  CV.init = function (container) {
    root = container;
    const tb = D.add(root, 'div', 'cv-toolbar');
    const b1 = D.add(tb, 'button', 'btn mini on', '值曲线'), b2 = D.add(tb, 'button', 'btn mini', '速度曲线');
    D.on(b1, 'click', () => { mode = 'value'; b1.classList.add('on'); b2.classList.remove('on'); CV.render(); });
    D.on(b2, 'click', () => { mode = 'speed'; b2.classList.add('on'); b1.classList.remove('on'); CV.render(); });
    const fit = D.add(tb, 'button', 'btn mini', '适应范围'); D.on(fit, 'click', () => { CV.auto = true; CV.render(); });
    const info = D.add(tb, 'span', 'cv-info'); CV.info = info;
    const wrap = D.add(root, 'div', 'cv-wrap');
    cv = D.add(wrap, 'canvas', 'cv-canvas');
    D.on(cv, 'mousedown', onDown);
    D.on(cv, 'dblclick', (e) => { const h = pick(e); if (h && h.kind === 'key') { const k = h.prop.keys[h.i]; App.sel.keys = props.map((p) => ({ key: p.key, index: h.i })).filter((s) => h.prop.keys[s.index]); App.setTime(k.t); App.refresh('timeline'); } });
    D.on(cv, 'wheel', (e) => { if (e.ctrlKey) { e.preventDefault(); TL.zoomBy(e.deltaY < 0 ? 1.15 : 0.87); } }, { passive: false });
  };
  function size() {
    const r = cv.parentElement.getBoundingClientRect();
    dpr = window.devicePixelRatio || 1; W = Math.max(100, r.width); H = Math.max(60, r.height);
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.width = W + 'px'; cv.style.height = H + 'px';
  }
  function tx(t) { return ML + (TL.timeToX(t) - TL.timeToX(0)) * ((W - ML - MR) / Math.max(1, TL.width() - TL.pad * 2)) * 1; }
  function tRange() { const k = (W - ML - MR) / Math.max(1, TL.width() - TL.pad * 2); return [TL.xToTime(0), TL.xToTime(0) + (W - ML - MR) / (TL.pps * k)]; }
  function vx(t) { const r = tRange(); return ML + ((t - r[0]) / (r[1] - r[0])) * (W - ML - MR); }
  function xt(x) { const r = tRange(); return r[0] + ((x - ML) / (W - ML - MR)) * (r[1] - r[0]); }
  function vy(v) { return MT + (1 - (v - vmin) / (vmax - vmin || 1)) * (H - MT - MB); }
  function yv(y) { return vmin + (1 - (y - MT) / (H - MT - MB)) * (vmax - vmin || 1); }

  function gather() {
    const comp = App.comp, out = [];
    const keys = App.sel.rows.length ? App.sel.rows : [];
    keys.forEach((k) => { const r = P.resolve(comp, k); if (r) out.push({ key: k, prop: r.prop, layer: r.layer, name: r.layer.name + ' · ' + k.split('.').pop() }); });
    if (!out.length && App.sel.layerIds.length) {
      App.sel.layerIds.forEach((id) => { const l = M.layerById(comp, id); if (l) P.flatRows(comp, l).forEach((row) => { if (row.prop.keys.length || row.prop.expression) out.push({ key: row.key, prop: row.prop, layer: l, name: l.name + ' · ' + row.label }); }); });
    }
    return out;
  }
  function comps(prop) { const v = prop.value; return typeof v === 'number' ? [0] : (Array.isArray(v) ? v.map((_, i) => i).slice(0, 3) : []); }
  function valAt(p, t, ctx) { try { return E.propValueSafe(ctx, p.layer, p.prop, t); } catch (e) { return A.keyValueAt(p.prop, t); } }

  CV.render = function () {
    if (!root || root.offsetParent === null) return;
    size();
    props = gather();
    hits = [];
    c = cv.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, W, H);
    c.fillStyle = '#12141a'; c.fillRect(0, 0, W, H);
    if (!props.length) { c.fillStyle = '#6b7382'; c.font = '12px "Microsoft YaHei UI", sans-serif'; c.fillText('在时间轴中选中带动画的属性，或选中一个图层查看它的曲线。', ML, H / 2); if (CV.info) CV.info.textContent = ''; return; }
    const ctx = App.ctx(), r = tRange();
    // 取值范围
    let lo = Infinity, hi = -Infinity;
    const N = Math.max(60, Math.round(W - ML - MR));
    const samples = props.map((p) => { const arr = new Float32Array(N + 1); for (let i = 0; i <= N; i++) { const t = r[0] + ((r[1] - r[0]) * i) / N; let v; if (mode === 'speed') { try { v = A.speedAt(p.prop, t, ctx); } catch (e) { v = 0; } } else v = valAt(p, t, ctx); arr[i] = typeof v === 'number' ? v : (Array.isArray(v) ? Math.max.apply(null, v.slice(0, 3)) : 0); if (arr[i] < lo) lo = arr[i]; if (arr[i] > hi) hi = arr[i]; } return arr; });
    if (mode === 'speed') lo = 0;
    if (!isFinite(lo) || !isFinite(hi)) { lo = 0; hi = 1; }
    if (CV.auto !== false || hi - lo < 1e-9) { const pad = (hi - lo) * 0.12 || 1; vmin = lo - pad; vmax = hi + pad; CV.auto = true; }
    // 网格
    c.font = '10px "Segoe UI", sans-serif'; c.textBaseline = 'middle';
    const rows = 5;
    for (let i = 0; i <= rows; i++) {
      const v = vmin + ((vmax - vmin) * i) / rows, y = Math.round(vy(v)) + 0.5;
      c.strokeStyle = i === 0 ? '#2c313a' : '#1d2128'; c.beginPath(); c.moveTo(ML, y); c.lineTo(W - MR, y); c.stroke();
      c.fillStyle = '#7c8594'; c.textAlign = 'right'; c.fillText(U.fmt(v, Math.abs(vmax - vmin) < 5 ? 2 : 1), ML - 5, y);
    }
    const fps = App.comp.fps, pps = (W - ML - MR) / (r[1] - r[0]);
    const steps = [1 / fps, 2 / fps, 5 / fps, 0.5, 1, 2, 5, 10, 30];
    let step = steps[steps.length - 1]; for (const s of steps) { if (s * pps >= 70) { step = s; break; } }
    c.textAlign = 'left'; c.textBaseline = 'top';
    for (let t = Math.ceil(r[0] / step) * step; t <= r[1]; t += step) {
      const x = Math.round(vx(t)) + 0.5;
      c.strokeStyle = '#1d2128'; c.beginPath(); c.moveTo(x, MT); c.lineTo(x, H - MB); c.stroke();
      c.fillStyle = '#7c8594'; c.fillText(U.fmt(t, step < 0.1 ? 2 : 1) + 's', x + 3, H - MB + 3);
    }
    // 曲线
    props.forEach((p, pi) => {
      const cs = mode === 'speed' ? [0] : comps(p.prop);
      cs.forEach((ci, k) => {
        const col = COLS[(pi * 3 + k) % COLS.length];
        c.strokeStyle = col; c.lineWidth = 1.6; c.beginPath();
        for (let i = 0; i <= N; i++) {
          const t = r[0] + ((r[1] - r[0]) * i) / N;
          let v;
          if (mode === 'speed') v = samples[pi][i];
          else { const vv = valAt(p, t, ctx); v = typeof vv === 'number' ? vv : (vv[ci] || 0); }
          const x = ML + ((W - ML - MR) * i) / N, y = U.clamp(vy(v), MT - 2, H - MB + 2);
          if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
        }
        c.stroke();
        if (p.prop.expression) { c.setLineDash([4, 3]); c.strokeStyle = col; c.globalAlpha = 0.5; c.stroke(); c.globalAlpha = 1; c.setLineDash([]); }
        // 关键帧与手柄
        const ks = p.prop.keys;
        ks.forEach((key, i) => {
          const kv = mode === 'speed' ? (() => { try { return A.speedAt(p.prop, key.t, ctx); } catch (e) { return 0; } })() : (() => { const vv = valAt(p, key.t, ctx); return typeof vv === 'number' ? vv : (vv[ci] || 0); })();
          const x = vx(key.t), y = vy(kv);
          if (mode === 'value' && key.out.type === 'bezier' && ks[i + 1]) {
            const nx = ks[i + 1], nv = (() => { const vv = valAt(p, nx.t, ctx); return typeof vv === 'number' ? vv : (vv[ci] || 0); })();
            const hx = vx(key.t + key.out.x * (nx.t - key.t)), hy = vy(key.v && typeof key.v === 'number' ? key.v + key.out.y * (nv - (typeof key.v === 'number' ? key.v : 0)) : kv + key.out.y * (nv - kv));
            c.strokeStyle = col; c.globalAlpha = 0.6; c.lineWidth = 1; c.beginPath(); c.moveTo(x, y); c.lineTo(hx, hy); c.stroke(); c.globalAlpha = 1;
            c.fillStyle = '#12141a'; c.strokeStyle = col; c.beginPath(); c.arc(hx, hy, 3.5, 0, 6.3); c.fill(); c.stroke();
            hits.push({ kind: 'out', prop: p.prop, i: i, ci: ci, x: hx, y: hy, key: p.key });
          }
          if (mode === 'value' && key.in.type === 'bezier' && ks[i - 1]) {
            const pv = ks[i - 1], pvv = (() => { const vv = valAt(p, pv.t, ctx); return typeof vv === 'number' ? vv : (vv[ci] || 0); })();
            const hx = vx(key.t - key.in.x * (key.t - pv.t)), hy = vy(kv - key.in.y * (kv - pvv));
            c.strokeStyle = col; c.globalAlpha = 0.6; c.lineWidth = 1; c.beginPath(); c.moveTo(x, y); c.lineTo(hx, hy); c.stroke(); c.globalAlpha = 1;
            c.fillStyle = '#12141a'; c.strokeStyle = col; c.beginPath(); c.arc(hx, hy, 3.5, 0, 6.3); c.fill(); c.stroke();
            hits.push({ kind: 'in', prop: p.prop, i: i, ci: ci, x: hx, y: hy, key: p.key });
          }
          const sel = App.sel.keys.some((s) => s.key === p.key && s.index === i);
          c.fillStyle = sel ? '#ffd166' : col; c.strokeStyle = '#12141a'; c.lineWidth = 1;
          c.beginPath(); c.moveTo(x, y - 5); c.lineTo(x + 5, y); c.lineTo(x, y + 5); c.lineTo(x - 5, y); c.closePath(); c.fill(); c.stroke();
          hits.push({ kind: 'key', prop: p.prop, i: i, ci: ci, x: x, y: y, key: p.key, pi: pi });
        });
      });
    });
    // 播放头
    const px = vx(App.time);
    if (px >= ML && px <= W - MR) { c.strokeStyle = '#ff5d73'; c.lineWidth = 1; c.beginPath(); c.moveTo(px, MT); c.lineTo(px, H - MB); c.stroke(); }
    if (CV.info) CV.info.textContent = props.map((p, i) => p.name + (p.prop.expression ? '（表达式）' : '')).join('   ');
  };
  CV.update = function () { CV.render(); };

  function pick(e) {
    const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    let best = null, bd = 9;
    for (const h of hits) { const d = Math.hypot(h.x - x, h.y - y); if (d < bd) { bd = d; best = h; } }
    return best;
  }
  function onDown(e) {
    const h = pick(e);
    const r = cv.getBoundingClientRect();
    if (!h) { // 拖动空白处：移动播放头
      const mv = (ev) => App.setTime(U.clamp(xt(ev.clientX - r.left), 0, App.comp.duration));
      mv(e);
      const up = () => { window.removeEventListener('mousemove', mv, true); window.removeEventListener('mouseup', up, true); };
      window.addEventListener('mousemove', mv, true); window.addEventListener('mouseup', up, true);
      return;
    }
    const prop = h.prop, key = prop.keys[h.i], x0 = e.clientX, y0 = e.clientY;
    const t0 = key.t, v0 = U.clone(key.v);
    App.begin();
    let moved = false;
    const mv = (ev) => {
      const dx = ev.clientX - x0, dy = ev.clientY - y0;
      if (Math.abs(dx) + Math.abs(dy) > 2) moved = true;
      if (!moved) return;
      const t = Math.max(0, xt(vx(t0) + dx)), v = yv(vy(typeof v0 === 'number' ? v0 : (v0[h.ci] || 0)) + dy);
      if (h.kind === 'key') {
        key.t = App.ui.snap ? Math.round(t * App.comp.fps) / App.comp.fps : t;
        if (mode === 'speed') {
          // 速度曲线中上下拖动：调整缓动手柄使该关键帧处的速度接近目标
          const ks = prop.keys, i = h.i;
          const mag = (a, b) => (typeof a === 'number' ? Math.abs(b - a) : Math.hypot.apply(null, a.map((x, j) => (b[j] || 0) - x)));
          if (ks[i + 1]) { const dt = ks[i + 1].t - key.t, d = mag(key.v, ks[i + 1].v); if (dt > 1e-6 && d > 1e-9) { key.out.type = 'bezier'; key.out.y = U.clamp((v * key.out.x * dt) / d, -3, 4); } }
          if (ks[i - 1]) { const dt = key.t - ks[i - 1].t, d = mag(ks[i - 1].v, key.v); if (dt > 1e-6 && d > 1e-9) { key.in.type = 'bezier'; key.in.y = U.clamp(1 - (v * (1 - key.in.x) * dt) / d, -3, 4); } }
        } else {
          const dv = v - (typeof v0 === 'number' ? v0 : (v0[h.ci] || 0));
          if (typeof v0 === 'number') key.v = v0 + dv; else key.v = v0.map((x, j) => (j === h.ci || ev.shiftKey ? x + dv : x));
        }
        prop.keys.sort((a, b) => a.t - b.t);
        App.sel.keys = [{ key: h.key, index: prop.keys.indexOf(key) }];
      } else if (h.kind === 'out' && prop.keys[h.i + 1]) {
        const nx = prop.keys[h.i + 1], dt = nx.t - key.t;
        const cur = (() => { const vv = valAt({ layer: null, prop: prop }, key.t, App.ctx()); return typeof vv === 'number' ? vv : (vv[h.ci] || 0); })();
        const nv = (() => { const vv = valAt({ layer: null, prop: prop }, nx.t, App.ctx()); return typeof vv === 'number' ? vv : (vv[h.ci] || 0); })();
        key.out.type = 'bezier';
        key.out.x = U.clamp((t - key.t) / dt, 0.02, 0.98);
        if (Math.abs(nv - cur) > 1e-9) key.out.y = U.clamp((v - cur) / (nv - cur), -2, 3);
      } else if (h.kind === 'in' && prop.keys[h.i - 1]) {
        const pv = prop.keys[h.i - 1], dt = key.t - pv.t;
        const cur = (() => { const vv = valAt({ layer: null, prop: prop }, key.t, App.ctx()); return typeof vv === 'number' ? vv : (vv[h.ci] || 0); })();
        const pvv = (() => { const vv = valAt({ layer: null, prop: prop }, pv.t, App.ctx()); return typeof vv === 'number' ? vv : (vv[h.ci] || 0); })();
        key.in.type = 'bezier';
        key.in.x = U.clamp((key.t - t) / dt, 0.02, 0.98);
        if (Math.abs(cur - pvv) > 1e-9) key.in.y = U.clamp((cur - v) / (cur - pvv), -2, 3);
      }
      App.changed('value');
    };
    const up = () => { window.removeEventListener('mousemove', mv, true); window.removeEventListener('mouseup', up, true); App.end(); };
    window.addEventListener('mousemove', mv, true); window.addEventListener('mouseup', up, true);
  }
})();
