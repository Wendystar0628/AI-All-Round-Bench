/* 时间轴：图层列表、轨道、关键帧（框选/移动/复制粘贴/删除/拉伸）、入出点、标记、工作区、播放控制 */
(function () {
  'use strict';
  const AE = window.AE, M = AE.Model, U = AE.U, A = AE.App, UI = AE.UI, el = UI.el;
  const TL = (AE.Timeline = {});
  let root, left, rowsEl, layersEl, ruler, rctx, rulerWrap, markersEl, tracks, canvasEl, head, timeEl, playBtn, loopBtn, snapBtn, followBtn, audioBtn, zoomEl, workEl;
  let pps = 96, rows = [], drag = null, rebuilding = false;
  const PAD = 14, ROW = 24;
  const BLENDS = [['normal', '正常'], ['add', '相加'], ['screen', '滤色'], ['multiply', '正片叠底'], ['overlay', '叠加']];
  const xOf = (t) => PAD + t * pps;
  const tOf = (x) => (x - PAD) / pps;

  TL.init = () => {
    root = document.getElementById('timeline');
    root.textContent = '';
    left = el('div', { id: 'tl-left' });
    const tr = el('div', { class: 'tl-transport' });
    const mk = (icon, title, fn) => { const b = el('button', { class: 'tool', title, onclick: fn }); b.appendChild(UI.icon(icon)); return b; };
    playBtn = mk('play', '播放 / 暂停（空格）', A.togglePlay);
    timeEl = el('input', { class: 'tl-time', spellcheck: 'false', title: '当前时间（分:秒:帧），可直接输入' });
    timeEl.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { const p = timeEl.value.split(':').map(Number); if (p.length === 3 && p.every(isFinite)) A.setTime(p[0] * 60 + p[1] + p[2] / A.comp().fps); timeEl.blur(); } });
    timeEl.addEventListener('blur', () => updateTime());
    loopBtn = el('button', { class: 'tool', title: '循环工作区', onclick: () => { A.loop = !A.loop; syncButtons(); } }); loopBtn.appendChild(UI.icon('loop'));
    const prev = mk('prev', '上一关键帧（J）', () => gotoKeyAny(-1)), next = mk('next', '下一关键帧（K）', () => gotoKeyAny(1));
    snapBtn = el('button', { class: 'tool', title: '吸附（关键帧吸附到帧、播放头与其它关键帧）', onclick: () => { A.snap = !A.snap; syncButtons(); } }); snapBtn.appendChild(UI.icon('snap'));
    followBtn = el('button', { class: 'tool', title: '导览：播放时按标记自动选中对应图层', onclick: () => { A.follow = !A.follow; syncButtons(); } }); followBtn.appendChild(UI.icon('layers'));
    audioBtn = el('button', { class: 'tool', title: '声音开关', onclick: () => { A.audioOn = !A.audioOn; if (!A.audioOn) AE.Sound.stop(); syncButtons(); } }); audioBtn.appendChild(UI.icon('sound'));
    zoomEl = el('input', { type: 'range', min: 20, max: 900, value: pps, style: { width: '90px' }, title: '时间轴缩放' });
    zoomEl.addEventListener('input', () => { const c = A.comp(); const mid = tOf(tracks.clientWidth / 2 + tracks.scrollLeft); pps = +zoomEl.value; renderTracks(); tracks.scrollLeft = Math.max(0, xOf(mid) - tracks.clientWidth / 2); drawRuler(); });
    const fitB = el('button', { class: 'btn sm', text: '适应', title: '缩放到刚好显示整个合成', onclick: () => { pps = Math.max(20, Math.min(900, (tracks.clientWidth - PAD * 2) / A.comp().duration)); zoomEl.value = pps; tracks.scrollLeft = 0; renderTracks(); drawRuler(); } });
    tr.append(playBtn, prev, next, timeEl, loopBtn, snapBtn, followBtn, audioBtn, el('span', { style: { flex: 1 } }), el('span', { text: '缩放', style: { color: 'var(--dim)' } }), zoomEl, fitB);
    layersEl = el('div', { class: 'tl-layers' });
    rowsEl = el('div', { class: 'tl-rows' });
    layersEl.appendChild(rowsEl);
    left.append(tr, layersEl);
    const right = el('div', { id: 'tl-right' });
    ruler = el('canvas', { class: 'tl-ruler' });
    rctx = ruler.getContext('2d');
    markersEl = el('div', { class: 'tl-markers' });
    rulerWrap = el('div', { class: 'tl-ruler-wrap' });
    rulerWrap.append(ruler, markersEl);
    tracks = el('div', { class: 'tl-tracks' });
    canvasEl = el('div', { class: 'tl-canvas' });
    head = el('div', { class: 'tl-head' });
    tracks.appendChild(canvasEl);
    right.append(rulerWrap, tracks);
    const resizer = el('div', { class: 'tl-resizer', title: '拖动调整时间轴高度' });
    root.append(left, right, resizer);
    // 标尺：点击/拖动定位；标记：拖动移动
    rulerWrap.addEventListener('pointerdown', (e) => {
      const hit = e.target.closest('.tl-marker');
      const p = (ev) => { const r = ruler.getBoundingClientRect(); return tOf(ev.clientX - r.left + tracks.scrollLeft); };
      if (hit) {
        const c = A.comp(), mk = c.markers[+hit.dataset.i];
        if (!mk) return;
        A.setTime(mk.t); if (mk.layerId) A.selectLayer(M.findLayer(c, mk.layerId));
        if (e.button === 2) return;
        A.begin(); drag = { type: 'marker', mk, i: +hit.dataset.i, t0: mk.t, sx: e.clientX }; rulerWrap.setPointerCapture(e.pointerId); return;
      }
      if (e.button !== 0) return;
      A.setTime(U.clamp(p(e), 0, A.comp().duration));
      drag = { type: 'scrub' }; rulerWrap.setPointerCapture(e.pointerId);
    });
    rulerWrap.addEventListener('pointermove', (e) => { if (!drag || (drag.type !== 'scrub' && drag.type !== 'marker')) return; const r = ruler.getBoundingClientRect(), t = U.clamp(tOf(e.clientX - r.left + tracks.scrollLeft), 0, A.comp().duration); if (drag.type === 'scrub') A.setTime(A.snap ? A.snapT(t) : t); else { drag.mk.t = A.snapT(t); A.changed('marker'); } });
    const endRulerDrag = () => { if (drag && drag.type === 'marker') { A.commit('移动标记'); A.emit('project'); } if (drag && (drag.type === 'marker' || drag.type === 'scrub')) drag = null; };
    rulerWrap.addEventListener('pointerup', endRulerDrag);
    rulerWrap.addEventListener('pointercancel', endRulerDrag);
    rulerWrap.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      const hit = e.target.closest('.tl-marker'), c = A.comp();
      if (hit) { const mk = c.markers[+hit.dataset.i]; UI.menu([{ head: '标记 ' + mk.name }, { label: '重命名…', run: () => UI.prompt('重命名标记', '名称', mk.name, (v) => { A.edit('重命名标记', () => { mk.name = v; }); A.emit('project'); }) }, { label: '删除标记', run: () => { A.edit('删除标记', () => { c.markers.splice(+hit.dataset.i, 1); }); A.emit('project'); } }], e.clientX, e.clientY); }
      else UI.menu([{ label: '在播放头处添加标记', kbd: 'M', run: () => A.addMarker(A.snapT(A.time)) }, { label: '工作区设为全段', run: () => { A.edit('工作区', () => { c.workStart = 0; c.workEnd = c.duration; }); A.emit('project'); } }], e.clientX, e.clientY);
    });
    // 轨道区
    tracks.addEventListener('scroll', () => { rowsEl.style.transform = 'translateY(' + -tracks.scrollTop + 'px)'; drawRuler(); });
    tracks.addEventListener('wheel', (e) => {
      if (e.ctrlKey) { e.preventDefault(); const r = tracks.getBoundingClientRect(), t = tOf(e.clientX - r.left + tracks.scrollLeft), f = Math.exp(-e.deltaY * 0.002); pps = U.clamp(pps * f, 20, 900); zoomEl.value = pps; renderTracks(); tracks.scrollLeft = xOf(t) - (e.clientX - r.left); drawRuler(); }
      else if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) { e.preventDefault(); tracks.scrollLeft += e.deltaX || e.deltaY; }
    }, { passive: false });
    canvasEl.addEventListener('pointerdown', onTrackDown);
    canvasEl.addEventListener('pointermove', onTrackMove);
    canvasEl.addEventListener('pointerup', onTrackUp);
    canvasEl.addEventListener('contextmenu', onTrackCtx);
    // 高度调整
    resizer.addEventListener('pointerdown', (e) => { const y0 = e.clientY, h0 = root.getBoundingClientRect().height; const mv = (ev) => { document.documentElement.style.setProperty('--tl-h', Math.round(U.clamp(h0 - (ev.clientY - y0), 120, innerHeight * 0.7)) + 'px'); A.requestRender(); }; const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); }; window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up); e.preventDefault(); });
    new ResizeObserver(() => { sizeRuler(); drawRuler(); }).observe(tracks);
    A.on('project', rebuild); A.on('select', () => { rebuild(); if (A.sel.length === 1) revealLayer(A.sel[0]); }); A.on('history', () => syncButtons());
    A.on('change', () => { if (!rebuilding) scheduleRebuild(); });
    A.on('time', updateTime); A.on('play', syncButtons);
    rebuild();
  };
  let rebuildTimer = 0;
  const scheduleRebuild = () => { clearTimeout(rebuildTimer); rebuildTimer = setTimeout(rebuild, 30); };
  function syncButtons() {
    playBtn.textContent = ''; playBtn.appendChild(UI.icon(A.playing ? 'pause' : 'play')); playBtn.classList.toggle('on', A.playing);
    loopBtn.classList.toggle('on', A.loop); snapBtn.classList.toggle('on', A.snap); followBtn.classList.toggle('on', A.follow); audioBtn.classList.toggle('on', A.audioOn);
  }
  function updateTime() { const c = A.comp(); if (document.activeElement !== timeEl) timeEl.value = U.timecode(A.time, c.fps); head.style.left = xOf(A.time) + 'px'; }
  function gotoKeyAny(dir) {
    const c = A.comp(), sel = A.layers(), list = [];
    for (const L of sel.length ? sel : c.layers) for (const p of AE.Props.timelineProps(L)) { const pr = M.getProp(L, p.path); if (pr && pr.keys) for (const k of pr.keys) list.push(k.t); }
    if (!list.length) { A.step(dir); return; }
    const eps = 1e-4;
    let best = null;
    for (const t of list) { if (dir < 0 && t < A.time - eps && (best === null || t > best)) best = t; if (dir > 0 && t > A.time + eps && (best === null || t < best)) best = t; }
    A.setTime(best === null ? (dir < 0 ? 0 : c.duration) : best);
  }
  TL.gotoKeyAny = gotoKeyAny;

  /* ---------- 重建 ---------- */
  // 让选中图层（及其属性行）出现在时间轴可见区域：图层在可见范围之外时把它滚到顶部
  function revealLayer(id) {
    const i = rows.findIndex((r) => r.type === 'layer' && r.L.id === id);
    if (i < 0) return;
    let n = 1;
    while (i + n < rows.length && rows[i + n].type === 'prop') n++;
    const y = i * ROW, h = tracks.clientHeight, need = Math.min(n, Math.max(1, Math.floor(h / ROW))) * ROW;
    if (y < tracks.scrollTop || y + need > tracks.scrollTop + h) tracks.scrollTop = Math.max(0, y - 1);
  }
  function rebuild() {
    if (rebuilding) return;
    rebuilding = true;
    const c = A.comp();
    rows = [];
    for (const L of c.layers) {
      rows.push({ type: 'layer', L });
      if (!L.expanded) continue;
      const auto = A.autoExpanded.has(L);
      for (const p of AE.Props.timelineProps(L)) {
        // 导览自动展开的图层只列出带关键帧 / 表达式的属性
        if (auto) { const pr = M.getProp(L, p.path); if (!(pr && (pr.keys || (pr.exprOn && pr.expr)))) continue; }
        rows.push({ type: 'prop', L, path: p.path, label: p.label });
      }
    }
    renderRows(); renderTracks(); drawRuler(); updateTime(); syncButtons();
    rebuilding = false;
  }
  function renderRows() {
    const c = A.comp();
    rowsEl.textContent = '';
    rows.forEach((r) => {
      if (r.type === 'layer') {
        const L = r.L, sel = A.sel.indexOf(L.id) >= 0;
        const row = el('div', { class: 'lrow' + (sel ? ' sel' : ''), data: { id: L.id } });
        const tw = el('span', { class: 'tw', text: L.expanded ? '▾' : '▸', title: '展开 / 收起属性', onclick: (e) => { e.stopPropagation(); L.expanded = !L.expanded; rebuild(); } });
        const ic = el('span', { class: 'ic' }); ic.appendChild(UI.typeIcon(L.type));
        const nm = el('span', { class: 'nm', text: L.name, title: '双击重命名' });
        nm.addEventListener('dblclick', () => { const inp = el('input', { value: L.name }); nm.textContent = ''; nm.appendChild(inp); inp.focus(); inp.select(); const done = () => { const v = inp.value.trim(); if (v && v !== L.name) { A.edit('重命名图层', () => { L.name = v; }); A.emit('project'); } else rebuild(); }; inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') done(); if (e.key === 'Escape') rebuild(); }); inp.addEventListener('blur', done); });
        const eye = el('button', { class: 'sw' + (L.visible ? ' on' : ''), title: '显示 / 隐藏', onclick: (e) => { e.stopPropagation(); A.edit('显示切换', () => { L.visible = !L.visible; }); A.emit('project'); } }); eye.appendChild(UI.icon(L.visible ? 'eye' : 'eyeOff'));
        const lock = el('button', { class: 'sw k' + (L.locked ? ' on' : ''), title: '锁定', onclick: (e) => { e.stopPropagation(); A.edit('锁定切换', () => { L.locked = !L.locked; }); A.emit('project'); } }); lock.appendChild(UI.icon(L.locked ? 'lock' : 'unlock'));
        row.append(tw, ic, nm);
        if (L.type === 'shape' || L.type === 'text' || L.type === 'null') { const b3 = el('button', { class: 'sw t3' + (L.is3D ? ' on' : ''), text: '3D', title: '三维图层开关', onclick: (e) => { e.stopPropagation(); A.edit('三维开关', () => { L.is3D = !L.is3D; }); A.emit('project'); } }); row.appendChild(b3); }
        if (L.type !== 'camera' && L.type !== 'light' && L.type !== 'sound' && L.type !== 'null') { const mb = el('button', { class: 'sw mb' + (L.motionBlur ? ' on' : ''), text: '糊', title: '图层运动模糊', onclick: (e) => { e.stopPropagation(); A.edit('运动模糊开关', () => { L.motionBlur = !L.motionBlur; }); A.emit('project'); } }); row.appendChild(mb); }
        if (L.type !== 'sound' && L.type !== 'camera' && L.type !== 'light') { const bl = UI.select({ options: BLENDS, value: L.blend || 'normal', cls: 'sel2', onChange: (v) => { A.edit('混合模式', () => { L.blend = v; }); A.emit('project'); } }); bl.addEventListener('pointerdown', (e) => e.stopPropagation()); row.appendChild(bl); }
        if (L.type !== 'camera' && L.type !== 'light') {
          const par = L.parent ? M.findLayer(c, L.parent) : null;
          const pb = el('button', { class: 'sw par', text: par ? '↳' + par.name : '—', title: '父级：点击设置', onclick: (e) => { e.stopPropagation(); const items = [{ label: '（无父级）', run: () => A.setParent(L, null) }]; for (const q of c.layers) if (q !== L && !A.isAncestor(L, q.id)) items.push({ label: q.name, run: () => A.setParent(L, q.id) }); UI.menu(items, e.clientX, e.clientY); } });
          row.appendChild(pb);
        }
        row.append(eye, lock);
        row.addEventListener('pointerdown', (e) => { if (e.target.closest('button,select,input')) return; if (e.shiftKey || e.ctrlKey) A.select(A.sel.indexOf(L.id) >= 0 ? A.sel.filter((x) => x !== L.id) : A.sel.concat(L.id)); else if (A.sel.indexOf(L.id) < 0 || A.sel.length > 1) A.selectLayer(L); });
        row.addEventListener('contextmenu', (e) => { e.preventDefault(); if (A.sel.indexOf(L.id) < 0) A.selectLayer(L); layerMenu(L, e.clientX, e.clientY); });
        rowsEl.appendChild(row);
      } else {
        const pr = M.getProp(r.L, r.path), has = pr && pr.keys && pr.keys.length, cur = A.propSel.some((q) => q.id === r.L.id && q.path === r.path);
        const row = el('div', { class: 'lrow prop' + (cur ? ' cur' : ''), data: { id: r.L.id, path: r.path } });
        row.append(el('span', { class: 'tw' }), el('span', { class: 'nm', text: r.label, title: '点击在曲线视图中查看' }));
        const prev = el('button', { class: 'kbtn', text: '‹', title: '上一个关键帧', onclick: () => A.gotoKey(r.L, r.path, -1) }), next = el('button', { class: 'kbtn', text: '›', title: '下一个关键帧', onclick: () => A.gotoKey(r.L, r.path, 1) });
        const add = el('button', { class: 'kbtn' + (has ? ' on' : ''), title: '添加 / 移除关键帧', onclick: () => (A.keyAt(r.L, r.path) >= 0 ? A.removeKey(r.L, r.path) : A.addKey(r.L, r.path)) }); add.appendChild(UI.icon('diamond', 11));
        row.append(prev, next, add);
        row.addEventListener('pointerdown', (e) => { if (e.target.closest('button')) return; A.propSel = [{ id: r.L.id, path: r.path }]; A.emit('propsel'); });
        rowsEl.appendChild(row);
      }
    });
  }
  function layerMenu(L, x, y) {
    const c = A.comp();
    UI.menu([
      { head: L.name },
      { label: '展开 / 收起属性', run: () => { L.expanded = !L.expanded; rebuild(); } },
      { label: '在播放头处添加标记', run: () => A.addMarker(A.snapT(A.time), L.name, L.id) },
      { sep: 1 },
      { label: '复制图层', kbd: 'Ctrl+D', run: A.duplicateLayers }, { label: '删除图层', kbd: 'Delete', run: A.deleteLayers },
      { label: '上移一层', kbd: 'Ctrl+]', run: () => A.moveLayer(L, -1) }, { label: '下移一层', kbd: 'Ctrl+[', run: () => A.moveLayer(L, 1) },
      { label: '预合成', kbd: 'Ctrl+Shift+C', run: A.precomp },
      { sep: 1 },
      { label: '入点设为播放头', kbd: 'Alt+[', run: () => { A.edit('设置入点', () => { L.in = Math.min(A.snapT(A.time), L.out - 1 / c.fps); }); A.emit('project'); } },
      { label: '出点设为播放头', kbd: 'Alt+]', run: () => { A.edit('设置出点', () => { L.out = Math.max(A.snapT(A.time), L.in + 1 / c.fps); }); A.emit('project'); } },
    ], x, y);
  }
  function sizeRuler() { const r = ruler.getBoundingClientRect(), d = Math.min(2, window.devicePixelRatio || 1); ruler.width = Math.max(2, Math.round(r.width * d)); ruler.height = Math.round(30 * d); }
  function drawRuler() {
    const d = Math.min(2, window.devicePixelRatio || 1), c = A.comp(), w = ruler.width, h = ruler.height;
    if (!w) return;
    rctx.setTransform(d, 0, 0, d, 0, 0); rctx.clearRect(0, 0, w / d, h / d);
    const steps = [1 / c.fps, 2 / c.fps, 5 / c.fps, 0.25, 0.5, 1, 2, 5, 10, 30];
    let step = steps[steps.length - 1];
    for (const s of steps) if (s * pps >= 64) { step = s; break; }
    const sub = step / (step <= 5 / c.fps ? 1 : 5), x0 = tracks.scrollLeft;
    rctx.font = '10px Consolas,monospace'; rctx.textBaseline = 'top';
    const t0 = Math.max(0, tOf(x0)), t1 = Math.min(c.duration, tOf(x0 + w / d));
    for (let t = Math.floor(t0 / sub) * sub; t <= t1 + 1e-9; t += sub) {
      const x = xOf(t) - x0, major = Math.abs(t / step - Math.round(t / step)) < 1e-6;
      rctx.strokeStyle = major ? '#7c8494' : '#454b57'; rctx.beginPath(); rctx.moveTo(Math.round(x) + 0.5, major ? 14 : 22); rctx.lineTo(Math.round(x) + 0.5, 30); rctx.stroke();
      if (major) { rctx.fillStyle = '#aab1bd'; rctx.fillText(step < 1 ? U.timecode(t, c.fps) : Math.round(t) + 's', x + 3, 2); }
    }
    renderMarkers();
  }
  // 标记用 DOM 元素叠在标尺上，便于点选、拖动与右键
  function renderMarkers() {
    const c = A.comp(), x0 = tracks.scrollLeft;
    markersEl.textContent = '';
    (c.markers || []).forEach((mk, i) => {
      const d = el('div', { class: 'tl-marker', data: { i }, title: '标记「' + mk.name + '」：拖动移动，右键重命名 / 删除' });
      d.style.left = (xOf(mk.t) - x0) + 'px';
      d.append(el('i'), el('span', { text: mk.name }));
      markersEl.appendChild(d);
    });
  }
  function renderTracks() {
    const c = A.comp(), w = Math.max(xOf(c.duration) + 60, tracks.clientWidth), h = rows.length * ROW + 8;
    canvasEl.style.width = w + 'px'; canvasEl.style.height = h + 'px';
    canvasEl.textContent = '';
    workEl = el('div', { class: 'tl-work' }); workEl.style.left = xOf(c.workStart) + 'px'; workEl.style.width = Math.max(2, (c.workEnd - c.workStart) * pps) + 'px';
    canvasEl.appendChild(workEl);
    rows.forEach((r, i) => {
      const y = i * ROW;
      if (r.type === 'layer') {
        const L = r.L, bar = el('div', { class: 'lbar' + (A.sel.indexOf(L.id) >= 0 ? ' sel' : '') + (L.type === 'sound' ? ' snd' : ''), text: L.name, data: { row: i } });
        bar.style.left = xOf(L.in) + 'px'; bar.style.width = Math.max(6, (L.out - L.in) * pps) + 'px'; bar.style.top = y + 4 + 'px';
        if (L.type === 'sound') for (const v of L.sound.voices) for (const ev of v.events) { const a = el('div', { class: 'lbar audio' }); a.style.left = xOf(ev.t) + 'px'; a.style.width = Math.max(2, ev.dur * pps) + 'px'; a.style.top = y + 7 + 'px'; a.style.opacity = 0.35 + 0.65 * (ev.vel === undefined ? 0.8 : ev.vel); canvasEl.appendChild(a); }
        canvasEl.appendChild(bar);
      } else {
        const pr = M.getProp(r.L, r.path);
        if (!pr || !pr.keys) return;
        pr.keys.forEach((k, ki) => {
          const sel = A.keySel.some((q) => q.id === r.L.id && q.path === r.path && Math.abs(q.t - k.t) < 1e-4);
          const d = el('div', { class: 'kd' + (sel ? ' sel' : '') + (k.to === 'hold' ? ' hold' : k.to === 'bezier' || k.ti === 'bezier' ? ' ease' : ''), data: { row: i, ki } });
          d.style.left = xOf(k.t) + 'px'; d.style.top = y + ROW / 2 + 'px';
          canvasEl.appendChild(d);
        });
      }
    });
    head.style.height = h + 'px';
    canvasEl.appendChild(head);
    updateTime();
  }

  /* ---------- 轨道交互 ---------- */
  const rowAt = (e) => { const r = canvasEl.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top, row: Math.floor((e.clientY - r.top) / ROW) }; };
  function onTrackDown(e) {
    if (e.button !== 0) return;
    const p = rowAt(e), r = rows[p.row], c = A.comp();
    if (!r) { if (!e.shiftKey) { A.keySel = []; A.emit('keys'); } return; }
    const t = e.target;
    if (r.type === 'layer') {
      if (A.sel.indexOf(r.L.id) < 0) A.selectLayer(r.L);
      // 指针在图层条内的横向位置：靠近左 / 右边缘 6px 内为修剪入点 / 出点，其余为整体移动
      const w = t.offsetWidth, bx = e.clientX - t.getBoundingClientRect().left;
      const edge = t.classList.contains('lbar') && w >= 16 ? (bx < 6 ? 'in' : bx > w - 6 ? 'out' : 'bar') : 'bar';
      A.begin();
      drag = { type: edge === 'bar' ? 'bar' : 'trim', L: r.L, edge, sx: e.clientX, in0: r.L.in, out0: r.L.out, st0: r.L.startTime };
      canvasEl.setPointerCapture(e.pointerId);
      return;
    }
    const pr = M.getProp(r.L, r.path);
    if (!pr || !pr.keys) return;
    const ki = +t.dataset.ki, k = pr.keys[ki];
    if (!k) return;
    const isSel = A.keySel.some((q) => q.id === r.L.id && q.path === r.path && Math.abs(q.t - k.t) < 1e-4);
    if (e.shiftKey) { if (!isSel) A.keySel.push({ id: r.L.id, path: r.path, t: k.t }); else A.keySel = A.keySel.filter((q) => !(q.id === r.L.id && q.path === r.path && Math.abs(q.t - k.t) < 1e-4)); A.emit('keys'); return; }
    if (!isSel) { A.keySel = [{ id: r.L.id, path: r.path, t: k.t }]; A.propSel = [{ id: r.L.id, path: r.path }]; A.emit('keys'); }
    A.begin();
    const ks = A.keyProps();
    drag = { type: e.altKey ? 'stretch' : 'keys', sx: e.clientX, items: ks.map((q) => ({ id: q.L.id, path: q.path, pr: q.pr, k: q.k, t0: q.k.t })), anchor: Math.min.apply(null, ks.map((q) => q.k.t)) };
    canvasEl.setPointerCapture(e.pointerId);
    e.stopPropagation();
  }
  function onTrackMove(e) {
    const p = rowAt(e), c = A.comp();
    if (!drag) {
      // 框选关键帧
      if (e.buttons === 1 && !e.target.closest('.kd,.lbar')) {
        if (!drag) drag = { type: 'marquee', x0: p.x, y0: p.y };
        let mq = canvasEl.querySelector('.tl-marquee');
        if (!mq) { mq = el('div', { class: 'tl-marquee' }); canvasEl.appendChild(mq); }
        mq.style.left = Math.min(drag.x0, p.x) + 'px'; mq.style.top = Math.min(drag.y0, p.y) + 'px'; mq.style.width = Math.abs(p.x - drag.x0) + 'px'; mq.style.height = Math.abs(p.y - drag.y0) + 'px';
      }
      return;
    }
    const dx = e.clientX - drag.sx;
    if (drag.type === 'bar') {
      let dt = A.snapT(dx / pps);
      if (A.snap && Math.abs(xOf(A.time) - (xOf(drag.in0) + dx)) < 7) dt = A.snapT(A.time - drag.in0);
      dt = Math.max(-drag.in0, Math.min(c.duration - drag.out0, dt));
      drag.L.in = drag.in0 + dt; drag.L.out = drag.out0 + dt; drag.L.startTime = drag.st0 + dt;
      A.changed('drag');
    } else if (drag.type === 'trim') {
      const dt = A.snapT(dx / pps);
      if (drag.edge === 'in') drag.L.in = U.clamp(drag.in0 + dt, 0, drag.L.out - 1 / c.fps); else drag.L.out = U.clamp(drag.out0 + dt, drag.L.in + 1 / c.fps, c.duration);
      A.changed('drag');
    } else if (drag.type === 'keys') {
      let dt = A.snapT(dx / pps);
      if (A.snap) for (const it of drag.items) { const x = xOf(it.t0) + dx; if (Math.abs(x - xOf(A.time)) < 7) { dt = A.snapT(A.time - it.t0); break; } }
      for (const it of drag.items) { it.k.t = U.clamp(A.snapT(it.t0 + dt), 0, c.duration); }
      for (const it of drag.items) M.sortKeys(it.pr);
      A.keySel = drag.items.map((it) => ({ id: it.id, path: it.path, t: it.k.t }));
      A.changed('drag');
    } else if (drag.type === 'stretch') {
      // 以最早的关键帧为基准按比例拉伸：指针到基准的距离之比即缩放系数
      const ax = xOf(drag.anchor), sx0 = drag.sx - canvasEl.getBoundingClientRect().left, f = Math.max(0.05, (sx0 + dx - ax) / Math.max(8, sx0 - ax));
      for (const it of drag.items) it.k.t = U.clamp(A.snapT(drag.anchor + (it.t0 - drag.anchor) * f), 0, c.duration);
      for (const it of drag.items) M.sortKeys(it.pr);
      A.keySel = drag.items.map((it) => ({ id: it.id, path: it.path, t: it.k.t }));
      A.changed('drag');
    } else if (drag.type === 'marquee') {
      const x0 = Math.min(drag.x0, p.x), x1 = Math.max(drag.x0, p.x), y0 = Math.min(drag.y0, p.y), y1 = Math.max(drag.y0, p.y), out = [];
      rows.forEach((r, i) => { if (r.type !== 'prop') return; const pr = M.getProp(r.L, r.path); if (!pr || !pr.keys) return; const y = i * ROW + ROW / 2; if (y < y0 || y > y1) return; for (const k of pr.keys) { const x = xOf(k.t); if (x >= x0 && x <= x1) out.push({ id: r.L.id, path: r.path, t: k.t }); } });
      A.keySel = out; A.emit('keys');
    }
  }
  function onTrackUp(e) {
    if (!drag) return;
    const d = drag;
    drag = null;
    try { canvasEl.releasePointerCapture(e.pointerId); } catch (err) { /* 已释放 */ }
    const mq = canvasEl.querySelector('.tl-marquee');
    if (mq) mq.remove();
    if (d.type === 'marquee') { A.emit('keys'); return; }
    A.commit(d.type === 'keys' ? '移动关键帧' : d.type === 'stretch' ? '拉伸关键帧' : d.type === 'bar' ? '移动图层条' : '修剪入出点');
    A.emit('project');
  }
  function onTrackCtx(e) {
    e.preventDefault();
    const p = rowAt(e), r = rows[p.row];
    if (e.target.classList.contains('kd')) { const pr = M.getProp(r.L, r.path), k = pr.keys[+e.target.dataset.ki]; if (!A.keySel.some((q) => q.id === r.L.id && q.path === r.path && Math.abs(q.t - k.t) < 1e-4)) { A.keySel = [{ id: r.L.id, path: r.path, t: k.t }]; A.emit('keys'); } }
    if (A.keySel.length) {
      const spatial = r.path === 'transform.position';
      UI.menu([
        { head: '关键帧（已选 ' + A.keySel.length + ' 个）' },
        { label: '缓入缓出', kbd: 'F9', run: () => A.setInterp('ease') }, { label: '线性', run: () => A.setInterp('linear') }, { label: '定格', run: () => A.setInterp('hold') },
        { label: '缓入', run: () => A.setInterp('easeIn') }, { label: '缓出', run: () => A.setInterp('easeOut') },
        ...(spatial ? [{ sep: 1 }, { label: '空间插值：直线', run: () => A.setInterp('spatialLinear') }, { label: '空间插值：曲线', run: () => A.setInterp('spatialBezier') }, { label: '空间插值：尖角', run: () => A.setInterp('spatialPoint') }] : []),
        { sep: 1 },
        { label: '复制', kbd: 'Ctrl+C', run: A.copyKeys }, { label: '粘贴到播放头', kbd: 'Ctrl+V', run: A.pasteKeys }, { label: '删除', kbd: 'Delete', run: A.deleteKeys },
        { label: '拉伸为 2 倍时长', run: () => A.stretchKeys(2) }, { label: '压缩为一半时长', run: () => A.stretchKeys(0.5) },
      ], e.clientX, e.clientY);
    } else if (r && r.type === 'layer') layerMenu(r.L, e.clientX, e.clientY);
    else UI.menu([{ label: '粘贴关键帧', kbd: 'Ctrl+V', run: A.pasteKeys }, { label: '全选关键帧', kbd: 'Ctrl+A', run: selectAllKeys }], e.clientX, e.clientY);
  }
  function selectAllKeys() {
    const out = [];
    for (const r of rows) { if (r.type !== 'prop') continue; const pr = M.getProp(r.L, r.path); if (pr && pr.keys) for (const k of pr.keys) out.push({ id: r.L.id, path: r.path, t: k.t }); }
    A.keySel = out; A.emit('keys');
  }
  TL.selectAllKeys = selectAllKeys;
  A.on('keys', () => { if (!rebuilding) { renderTracks(); renderRows(); } });
  A.on('propsel', () => { if (!rebuilding) renderRows(); });
})();
