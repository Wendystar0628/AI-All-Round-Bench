/* 时间轴：图层列表、标尺、工作区、播放头、关键帧（框选 / 移动 / 复制粘贴 / 删除 / 按比例拉伸）、缩放与吸附 */
(function () {
  'use strict';
  const FM = window.FM, U = FM.U, M = FM.M, A = FM.A, E = FM.E, D = FM.DOM, P = FM.Props;
  const TL = FM.Timeline = {};
  const LEFT = 268, PAD = 24;
  TL.pps = 70; TL.pad = PAD; TL.left = LEFT;
  let root, scroll, inner, rulerCv, playhead, timeLabel, rowsEl = [];

  TL.timeToX = (t) => PAD + t * TL.pps;
  TL.xToTime = (x) => (x - PAD) / TL.pps;
  TL.width = () => Math.max(600, (scroll ? scroll.clientWidth - LEFT : 900) - 2);

  TL.init = function (container) {
    root = container;
    const tb = D.add(root, 'div', 'tl-toolbar');
    const g1 = D.add(tb, 'div', 'tbg');
    const bStart = D.btn(g1, 'prev', '跳到开始（Home）'); D.on(bStart, 'click', () => App.setTime(0));
    const bPrev = D.btn(g1, 'prev', '上一帧（PageDown）'); D.on(bPrev, 'click', () => App.stepFrame(-1));
    const bPlay = D.btn(g1, 'play', '播放 / 暂停（空格）', 'play'); D.on(bPlay, 'click', () => App.togglePlay()); TL.playBtn = bPlay;
    const bNext = D.btn(g1, 'next', '下一帧（PageUp）'); D.on(bNext, 'click', () => App.stepFrame(1));
    const bEnd = D.btn(g1, 'next', '跳到结束（End）'); D.on(bEnd, 'click', () => App.setTime(App.comp.duration));
    const bLoop = D.btn(g1, 'loop', '循环工作区', 'on'); D.on(bLoop, 'click', () => { App.ui.loop = !App.ui.loop; bLoop.classList.toggle('on', App.ui.loop); });
    timeLabel = D.add(tb, 'div', 'tl-time', '0:00:00');
    const g2 = D.add(tb, 'div', 'tbg');
    const mk = (label, title, fn) => { const b = D.add(g2, 'button', 'btn mini', label); b.title = title; D.on(b, 'click', fn); return b; };
    mk('缓入缓出', 'F9', () => App.keyEase('ease'));
    mk('线性', '', () => App.keyEase('linear'));
    mk('定格', '', () => App.keyEase('hold'));
    mk('缓入', '', () => App.keyEase('in'));
    mk('缓出', '', () => App.keyEase('out'));
    mk('复制', 'Ctrl+C', () => App.copyKeys());
    mk('粘贴', 'Ctrl+V', () => App.pasteKeys());
    mk('删除', 'Delete', () => App.deleteKeys());
    mk('拉伸…', '按比例拉伸所选关键帧的时间（也可 Alt+拖动）', () => App.stretchKeysDialog());
    const snapB = mk('吸附', '吸附到帧、播放头与相邻关键帧', () => { App.ui.snap = !App.ui.snap; snapB.classList.toggle('on', App.ui.snap); });
    snapB.classList.toggle('on', App.ui.snap);
    const g3 = D.add(tb, 'div', 'tbg right');
    const zOut = D.btn(g3, 'zoom', '缩小时间轴（Ctrl+滚轮）', 'flip'); D.on(zOut, 'click', () => TL.zoomBy(0.75));
    const zIn = D.btn(g3, 'zoom', '放大时间轴（Ctrl+滚轮）'); D.on(zIn, 'click', () => TL.zoomBy(1.33));
    const fit = D.add(g3, 'button', 'btn mini', '适应'); D.on(fit, 'click', () => TL.fit());
    scroll = D.add(root, 'div', 'tl-scroll');
    inner = D.add(scroll, 'div', 'tl-inner');
    D.on(scroll, 'wheel', (e) => {
      if (e.ctrlKey || e.metaKey) { e.preventDefault(); const r = scroll.getBoundingClientRect(); TL.zoomBy(e.deltaY < 0 ? 1.15 : 0.87, e.clientX - r.left - LEFT + scroll.scrollLeft); }
      else if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) { scroll.scrollLeft += e.deltaX || e.deltaY; e.preventDefault(); }
    }, { passive: false });
    D.on(scroll, 'scroll', () => { if (rulerCv) drawRuler(); });
  };
  TL.zoomBy = function (k, anchorX) {
    const comp = App.comp;
    const ax = anchorX === undefined ? scroll.scrollLeft : anchorX;
    const t = TL.xToTime(ax);
    TL.pps = U.clamp(TL.pps * k, 4, 3000);
    TL.render();
    scroll.scrollLeft = Math.max(0, TL.timeToX(t) - (anchorX === undefined ? scroll.clientWidth / 2 : anchorX));
    drawRuler();
  };
  TL.fit = function () { const comp = App.comp; TL.pps = U.clamp((TL.width() - PAD * 2) / comp.duration, 4, 3000); TL.render(); scroll.scrollLeft = 0; };

  function drawRuler() {
    if (!rulerCv) return;
    const comp = App.comp, w = TL.width(), h = 30, dpr = window.devicePixelRatio || 1;
    rulerCv.width = Math.round(w * dpr); rulerCv.height = Math.round(h * dpr);
    rulerCv.style.width = w + 'px'; rulerCv.style.height = h + 'px';
    const c = rulerCv.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, w, h);
    c.fillStyle = '#16191f'; c.fillRect(0, 0, w, h);
    const fps = comp.fps, pps = TL.pps;
    const steps = [1 / fps, 2 / fps, 5 / fps, 10 / fps, 0.5, 1, 2, 5, 10, 30, 60];
    let step = steps[steps.length - 1];
    for (const s of steps) { if (s * pps >= 64) { step = s; break; } }
    const t0 = Math.max(0, TL.xToTime(0)), t1 = TL.xToTime(w);
    c.font = '10px "Segoe UI", "Microsoft YaHei UI", sans-serif';
    c.textBaseline = 'top';
    const sub = step >= 1 ? step / 5 : 1 / fps;
    for (let t = Math.floor(t0 / sub) * sub; t <= t1; t += sub) {
      if (t < 0) continue;
      const x = Math.round(TL.timeToX(t)) + 0.5;
      const major = Math.abs(t / step - Math.round(t / step)) < 1e-6;
      c.strokeStyle = major ? '#5a6270' : '#2c313a';
      c.beginPath(); c.moveTo(x, major ? 12 : 22); c.lineTo(x, h); c.stroke();
      if (major) {
        const fr = Math.round(t * fps + 1e-6);
        c.fillStyle = '#aab2c0';
        const sec = Math.floor(fr / fps), f = fr % fps;
        c.fillText(sec + ':' + String(f).padStart(2, '0'), x + 3, 1);
      }
    }
    // 工作区
    const wx0 = TL.timeToX(comp.workStart), wx1 = TL.timeToX(comp.workEnd);
    c.fillStyle = 'rgba(77,163,255,0.22)'; c.fillRect(wx0, 0, wx1 - wx0, 9);
    c.fillStyle = '#4da3ff'; c.fillRect(wx0, 0, 3, 9); c.fillRect(wx1 - 3, 0, 3, 9);
    c.fillStyle = 'rgba(77,163,255,0.5)'; c.fillRect(wx0, 8, wx1 - wx0, 1);
  }

  function layerKeys(comp, layer) {
    const set = [];
    const walk = (o) => {
      if (Array.isArray(o)) { o.forEach(walk); return; }
      if (!o || typeof o !== 'object') return;
      if (M.isProp(o)) { for (const k of o.keys) set.push(k.t); return; }
      for (const k in o) if (k[0] !== '_' && k !== 'nodeGraph') walk(o[k]);
    };
    walk(layer);
    set.sort((a, b) => a - b);
    return set.filter((t, i) => i === 0 || t - set[i - 1] > 1e-4);
  }
  TL.layerKeys = layerKeys;

  function diamond(parent, x, rowKey, index, cls, title) {
    const k = D.add(parent, 'div', 'kf ' + (cls || ''));
    k.style.left = x + 'px';
    if (rowKey) { k.dataset.key = rowKey; k.dataset.idx = index; }
    if (title) k.title = title;
    return k;
  }

  function selectedKeysSet() { const s = new Set(); App.sel.keys.forEach((k) => s.add(k.key + '#' + k.index)); return s; }

  TL.render = function () {
    if (!root) return;
    const comp = App.comp, w = TL.width(), selLayers = new Set(App.sel.layerIds), selKeys = selectedKeysSet();
    const st = scroll.scrollTop, sl = scroll.scrollLeft;
    D.clear(inner);
    inner.style.width = (LEFT + w) + 'px';
    const rr = D.add(inner, 'div', 'tl-ruler-row');
    const corner = D.add(rr, 'div', 'tl-corner');
    D.add(corner, 'span', null, '图层');
    const addB = D.add(corner, 'button', 'btn mini', '＋ 图层');
    D.on(addB, 'click', (e) => { const r = e.target.getBoundingClientRect(); D.menu(App.layerMenu(), r.left, r.bottom); });
    const rc = D.add(rr, 'div', 'tl-ruler'); rc.style.width = w + 'px';
    rulerCv = D.add(rc, 'canvas', 'ruler-cv');
    drawRuler();
    D.on(rc, 'mousedown', (e) => {
      const r = rc.getBoundingClientRect(), x0 = e.clientX - r.left;
      const hitWork = (t) => { const comp2 = App.comp; if (Math.abs(TL.timeToX(comp2.workStart) - x0) < 6) return 's'; if (Math.abs(TL.timeToX(comp2.workEnd) - x0) < 6) return 'e'; return null; };
      let mode = hitWork(x0) || 'play';
      const apply = (x) => {
        const t = U.clamp(TL.xToTime(x), 0, App.comp.duration);
        if (mode === 'play') App.setTime(App.ui.snap ? Math.round(t * App.comp.fps) / App.comp.fps : t);
        else if (mode === 's') { App.comp.workStart = U.clamp(t, 0, App.comp.workEnd - 0.01); App.changed('value'); }
        else { App.comp.workEnd = U.clamp(t, App.comp.workStart + 0.01, App.comp.duration); App.changed('value'); }
        drawRuler();
      };
      apply(x0);
      const mv = (ev) => apply(ev.clientX - r.left);
      const up = () => { window.removeEventListener('mousemove', mv, true); window.removeEventListener('mouseup', up, true); };
      window.addEventListener('mousemove', mv, true); window.addEventListener('mouseup', up, true);
    });
    rowsEl = [];
    comp.layers.forEach((layer) => {
      const lr = D.add(inner, 'div', 'tl-row layer' + (selLayers.has(layer.id) ? ' sel' : '') + (layer.enabled ? '' : ' off'));
      const left = D.add(lr, 'div', 'tl-left');
      const eye = D.btn(left, layer.enabled ? 'eye' : 'eyeOff', '显示 / 隐藏', 'mini' + (layer.enabled ? ' on' : ''));
      D.on(eye, 'click', (e) => { e.stopPropagation(); App.begin(); layer.enabled = !layer.enabled; App.changed(); App.end(); });
      const lock = D.btn(left, 'lock', '锁定', 'mini' + (layer.locked ? ' on' : ''));
      D.on(lock, 'click', (e) => { e.stopPropagation(); App.begin(); layer.locked = !layer.locked; App.changed(); App.end(); });
      const c3 = D.btn(left, 'cube', '三维图层', 'mini' + (layer.threeD ? ' on' : ''));
      D.on(c3, 'click', (e) => { e.stopPropagation(); App.begin(); layer.threeD = !layer.threeD; App.changed(); App.end(); });
      const mb = D.btn(left, 'blur', '运动模糊', 'mini' + (layer.motionBlur ? ' on' : ''));
      D.on(mb, 'click', (e) => { e.stopPropagation(); App.begin(); layer.motionBlur = !layer.motionBlur; App.changed(); App.end(); });
      const dot = D.add(left, 'span', 'ldot'); dot.style.background = layer.label || '#4da3ff';
      const exp = App.ui.expanded.has(layer.id);
      const caret = D.add(left, 'span', 'caret', exp ? '▾' : '▸');
      D.on(caret, 'click', (e) => { e.stopPropagation(); if (exp) App.ui.expanded.delete(layer.id); else App.ui.expanded.add(layer.id); TL.render(); });
      const nm = D.add(left, 'span', 'lname', layer.name);
      nm.title = '双击重命名';
      D.on(nm, 'dblclick', (e) => { e.stopPropagation(); D.prompt('图层名称', layer.name, (v) => { if (v) { App.begin(); layer.name = v; App.changed(); App.end(); } }); });
      const par = layer.parentId ? M.layerById(comp, layer.parentId) : null;
      if (par) D.add(left, 'span', 'lparent', '↳ ' + par.name);
      if (layer.type === 'precomp' || layer.type === 'geometry' || layer.type === 'particles') D.add(left, 'span', 'ltag', M.LAYER_TYPES[layer.type]);
      D.on(left, 'mousedown', (e) => { if (e.target.closest('button') || e.target.closest('.caret')) return; App.select([layer.id], e.shiftKey || e.ctrlKey || e.metaKey); });
      const track = D.add(lr, 'div', 'tl-track'); track.style.width = w + 'px';
      const inP = layer.inPoint || 0, outP = E.outPoint(comp, layer);
      const bar = D.add(track, 'div', 'tbar ' + layer.type); bar.style.left = TL.timeToX(inP) + 'px'; bar.style.width = Math.max(2, (outP - inP) * TL.pps) + 'px';
      bar.style.setProperty('--lc', layer.label || '#4da3ff');
      const h1 = D.add(bar, 'div', 'thandle l'), h2 = D.add(bar, 'div', 'thandle r');
      [h1, h2].forEach((h, i) => D.on(h, 'mousedown', (e) => {
        e.stopPropagation(); e.preventDefault();
        const x0 = e.clientX, o0 = i ? outP : inP;
        App.begin();
        const mv = (ev) => { const t = U.clamp(o0 + (ev.clientX - x0) / TL.pps, 0, App.comp.duration); if (i) layer.outPoint = Math.max(layer.inPoint + 0.01, t); else layer.inPoint = Math.min(t, outP - 0.01); App.changed('value'); };
        const up = () => { window.removeEventListener('mousemove', mv, true); window.removeEventListener('mouseup', up, true); App.end(); };
        window.addEventListener('mousemove', mv, true); window.addEventListener('mouseup', up, true);
      }));
      if (layer.type === 'tone' && FM.Tone) {
        const cv = D.add(bar, 'canvas', 'wave'); cv.width = Math.max(2, Math.round(bar.offsetWidth || (outP - inP) * TL.pps)); cv.height = 16; cv.style.width = Math.max(2, (outP - inP) * TL.pps) + 'px';
        FM.Tone.drawWave(cv, layer, comp);
      }
      const keys = layerKeys(comp, layer);
      keys.forEach((t) => diamond(track, TL.timeToX(t), null, 0, 'sum', '关键帧 ' + U.fmt(t, 3) + 's'));
      if (exp) {
        const rows = P.tree(comp, layer);
        const show = [];
        const walk = (gs, depth) => gs.forEach((g) => {
          const anim = g.rows.filter((r) => r.prop && ['num', 'vec', 'color', 'path'].indexOf(r.kind) >= 0);
          const hasKeys = anim.some((r) => r.prop.keys.length);
          if (anim.length && (depth === 0 || hasKeys)) show.push({ g: g, depth: depth, rows: anim });
          walk(g.groups, depth + 1);
        });
        walk(rows, 0);
        show.forEach((sg) => {
          sg.rows.forEach((row) => {
            const pr = D.add(inner, 'div', 'tl-row prop' + (App.sel.rows.indexOf(row.key) >= 0 ? ' sel' : ''));
            const pl = D.add(pr, 'div', 'tl-left prop-left');
            pl.style.paddingLeft = (16 + sg.depth * 14) + 'px';
            const sw = D.btn(pl, 'stopwatch', '开启动画', 'mini' + (row.prop.animated || row.prop.keys.length ? ' on' : ''));
            D.on(sw, 'click', (e) => { e.stopPropagation(); App.begin(); if (row.prop.animated || row.prop.keys.length) A.disableAnim(row.prop, App.time); else A.enableAnim(row.prop, App.time); App.changed(); App.end(); });
            D.add(pl, 'span', 'pname', row.label);
            D.on(pl, 'mousedown', (e) => { if (e.target.closest('button')) return; App.selectRows([row.key], e.shiftKey || e.ctrlKey || e.metaKey); });
            const pt = D.add(pr, 'div', 'tl-track'); pt.style.width = w + 'px';
            const ks = row.prop.keys;
            if (ks.length) { const kb = D.add(pt, 'div', 'kbar'); kb.style.left = TL.timeToX(ks[0].t) + 'px'; kb.style.width = Math.max(1, (ks[ks.length - 1].t - ks[0].t) * TL.pps) + 'px'; }
            ks.forEach((k, i) => {
              const d = diamond(pt, TL.timeToX(k.t), row.key, i, (selKeys.has(row.key + '#' + i) ? 'sel ' : '') + (k.out.type === 'hold' ? 'hold ' : '') + (k.out.type === 'bezier' || k.in.type === 'bezier' ? 'ease' : ''), U.fmt(k.t, 3) + 's · ' + row.label);
              d._prop = row.prop; d._idx = i; d._layer = layer;
            });
            pt._row = row; pt._layer = layer;
            D.on(pt, 'mousedown', (e) => onTrackDown(e, pt, row, layer));
          });
        });
      }
      rowsEl.push(lr);
    });
    playhead = D.add(inner, 'div', 'tl-playhead');
    const ph = D.add(playhead, 'div', 'ph-head');
    D.on(ph, 'mousedown', (e) => { e.stopPropagation(); e.preventDefault(); const r = inner.getBoundingClientRect(); const mv = (ev) => App.setTime(U.clamp(TL.xToTime(ev.clientX - r.left - LEFT), 0, App.comp.duration)); mv(e); const up = () => { window.removeEventListener('mousemove', mv, true); window.removeEventListener('mouseup', up, true); }; window.addEventListener('mousemove', mv, true); window.addEventListener('mouseup', up, true); });
    scroll.scrollTop = st; scroll.scrollLeft = sl;
    TL.update();
  };

  // 轨道空白处：框选关键帧
  function onTrackDown(e, trackEl, row, layer) {
    if (e.button !== 0) return;
    const r = trackEl.getBoundingClientRect(), x0 = e.clientX - r.left, y0 = e.clientY;
    const mq = D.add(inner, 'div', 'marquee');
    const base = inner.getBoundingClientRect();
    const mv = (ev) => {
      const x1 = ev.clientX - r.left, y1 = ev.clientY;
      mq.style.left = (LEFT + Math.min(x0, x1)) + 'px'; mq.style.top = (Math.min(y0, y1) - base.top + scroll.scrollTop) + 'px';
      mq.style.width = Math.abs(x1 - x0) + 'px'; mq.style.height = Math.abs(y1 - y0) + 'px';
    };
    const up = (ev) => {
      window.removeEventListener('mousemove', mv, true); window.removeEventListener('mouseup', up, true);
      mq.remove();
      const x1 = ev.clientX - r.left, y1 = ev.clientY;
      if (Math.abs(x1 - x0) < 3 && Math.abs(y1 - y0) < 3) { if (!e.shiftKey) App.sel.keys = []; App.refresh('timeline'); return; }
      const t0 = TL.xToTime(Math.min(x0, x1)), t1 = TL.xToTime(Math.max(x0, x1)), ya = Math.min(y0, y1), yb = Math.max(y0, y1);
      const sel = [];
      inner.querySelectorAll('.tl-row.prop').forEach((pr) => {
        const b = pr.getBoundingClientRect();
        if (b.bottom < ya || b.top > yb) return;
        pr.querySelectorAll('.kf').forEach((k) => { const kx = parseFloat(k.style.left); if (kx >= Math.min(x0, x1) - 3 && kx <= Math.max(x0, x1) + 3) sel.push({ key: k.dataset.key, index: +k.dataset.idx }); });
      });
      void t0; void t1;
      App.sel.keys = e.shiftKey ? App.sel.keys.concat(sel.filter((s) => !App.sel.keys.some((x) => x.key === s.key && x.index === s.index))) : sel;
      App.refresh('timeline');
    };
    mv(e);
    window.addEventListener('mousemove', mv, true); window.addEventListener('mouseup', up, true);
  }

  // 关键帧拖动（移动 / Alt 拉伸）——事件委托
  function keyDown(e) {
    const k = e.target.closest('.kf');
    if (!k || !k.dataset.key) return;
    e.preventDefault(); e.stopPropagation();
    const key = k.dataset.key, index = +k.dataset.idx;
    const isSel = App.sel.keys.some((s) => s.key === key && s.index === index);
    if (e.shiftKey) { if (isSel) App.sel.keys = App.sel.keys.filter((s) => !(s.key === key && s.index === index)); else App.sel.keys.push({ key: key, index: index }); App.refresh('timeline'); return; }
    if (!isSel) { App.sel.keys = [{ key: key, index: index }]; App.selectRows([key], false, true); }
    if (e.detail === 2) { const r = P.resolve(App.comp, key); if (r) App.setTime(r.prop.keys[index].t); return; }
    const items = App.sel.keys.map((s) => { const r = P.resolve(App.comp, s.key); return r ? { prop: r.prop, key: s.key, index: s.index, t: r.prop.keys[s.index] ? r.prop.keys[s.index].t : 0 } : null; }).filter(Boolean);
    if (!items.length) return;
    const x0 = e.clientX, stretch = e.altKey, fps = App.comp.fps;
    const tMin = Math.min.apply(null, items.map((i) => i.t)), tMax = Math.max.apply(null, items.map((i) => i.t));
    const orig = items.map((i) => i.t);
    const others = [];
    items.forEach((i) => i.prop.keys.forEach((kk, j) => { if (!items.some((x) => x.prop === i.prop && x.index === j)) others.push(kk.t); }));
    App.begin();
    let moved = false;
    const mv = (ev) => {
      const dx = (ev.clientX - x0) / TL.pps;
      if (Math.abs(ev.clientX - x0) > 2) moved = true;
      if (!moved) return;
      items.forEach((it, n) => {
        let t;
        if (stretch) { const span = tMax - tMin; t = span > 1e-6 ? tMin + (orig[n] - tMin) * Math.max(0.05, (span + dx) / span) : orig[n] + dx; }
        else {
          t = orig[n] + dx;
          if (App.ui.snap) {
            const f = Math.round(t * fps) / fps;
            const cands = [App.time].concat(others);
            let best = f, bd = Math.abs(t - f);
            for (const c of cands) { const d = Math.abs(t - c); if (d * TL.pps < 7 && d < bd) { best = c; bd = d; } }
            t = best;
          }
        }
        it.prop.keys[it.index].t = Math.max(0, t);
      });
      items.forEach((it) => { it.prop.keys.sort((a, b) => a.t - b.t); });
      App.changed('value');
      App.ui.draggingKeys = true;
    };
    const up = () => {
      window.removeEventListener('mousemove', mv, true); window.removeEventListener('mouseup', up, true);
      App.ui.draggingKeys = false;
      App.end();
    };
    window.addEventListener('mousemove', mv, true); window.addEventListener('mouseup', up, true);
  }
  TL.keyDown = keyDown;

  TL.update = function () {
    if (!playhead || !App.comp) return;
    const comp = App.comp, t = App.time;
    const x = TL.timeToX(t);
    playhead.style.left = (LEFT + x) + 'px';
    playhead.style.height = inner.scrollHeight + 'px';
    const fr = Math.round(t * comp.fps + 1e-6);
    const sec = Math.floor(fr / comp.fps), f = fr % comp.fps;
    timeLabel.textContent = sec + ':' + String(f).padStart(2, '0') + '  ·  ' + U.fmt(t, 3) + 's';
    if (TL.playBtn) { const playing = App.playing; if (TL.playBtn._p !== playing) { TL.playBtn._p = playing; D.clear(TL.playBtn); TL.playBtn.appendChild(D.icon(playing ? 'pause' : 'play')); } }
    // 播放头滚出视野时跟随
    if (App.playing) { const vis0 = scroll.scrollLeft, vis1 = vis0 + scroll.clientWidth - LEFT; if (x < vis0 || x > vis1 - 40) scroll.scrollLeft = Math.max(0, x - 80); }
  };
})();
