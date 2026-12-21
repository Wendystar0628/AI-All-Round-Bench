// ui.js — main UI: project panel, comp tabs, properties, timeline, graph editor; view interactions in ui_view.js
import { makeLayer, makeComp, findLayer, setKeyframe, removeKeyframe, BLEND_NAMES, LAYER_TYPES, makeProp } from './model.js';
import { evalProp, makeCtx, worldMatrix, evalTransform, keyframeValueAt } from './eval.js';
import { clamp, fmtTime } from './util.js';
import { collectProps, getByPath, $, icon, makePropRow, sect, fmtVal, parseVal } from './ui_core.js';
import { attachView } from './ui_view.js';

export function buildUI(app) {
  const ui = {};
  const ROW_H = 22;
  const selKf = [];
  let kfClip = null;
  let tlDrag = null;
  let tlCanvas, tlCtx;

  const propRow = makePropRow(app, refreshAll);

  // ---------------- top / project ----------------
  function renderCompTabs() {
    const el = $('compTabs');
    el.innerHTML = '';
    for (const c of app.project.comps) {
      const d = document.createElement('div');
      d.className = 'ctab' + (c.id === app.project.activeCompId ? ' active' : '');
      d.textContent = `${c.name}  ${c.width}×${c.height}@${c.fps}`;
      d.onclick = () => { app.project.activeCompId = c.id; app.time = 0; app.markDirty(); refreshAll(); };
      el.appendChild(d);
    }
  }
  function renderProjectTree() {
    const el = $('projectTree');
    el.innerHTML = '';
    const p = document.createElement('div');
    p.className = 'ptree';
    p.textContent = '📁 ' + app.project.name;
    el.appendChild(p);
    for (const c of app.project.comps) {
      const d = document.createElement('div');
      d.className = 'ptree' + (c.id === app.project.activeCompId ? ' sel' : '');
      d.textContent = `🎬 ${c.name}`;
      d.onclick = () => { app.project.activeCompId = c.id; refreshAll(); };
      el.appendChild(d);
      for (const l of c.layers) {
        const r = document.createElement('div');
        r.className = 'ptree';
        r.style.paddingLeft = '22px';
        r.textContent = `${icon(l.type)} ${l.name}`;
        r.onclick = () => { app.project.activeCompId = c.id; app.sel = new Set([l.id]); refreshAll(); };
        el.appendChild(r);
      }
    }
    const bar = document.createElement('div');
    bar.className = 'btnrow';
    for (const t of LAYER_TYPES) {
      const b = document.createElement('button');
      b.textContent = icon(t);
      b.title = '新建' + t + '图层';
      b.onclick = () => addLayer(t);
      bar.appendChild(b);
    }
    el.appendChild(bar);
  }
  function addLayer(type) {
    app.undo.push('addlayer');
    const comp = app.activeComp();
    const l = makeLayer(type);
    if (type === 'shape') {
      l.content.items.push({
        type: 'group', name: '组 1',
        transform: { position: makeProp([0, 0]), scale: makeProp([100, 100]), rotation: makeProp(0), opacity: makeProp(100) },
        items: [
          { type: 'path', name: '矩形', shape: makeProp({ closed: true, pts: [-100, -60, 100, -60, 100, 60, -100, 60].reduce((a, _, i, arr) => { if (i % 2 === 0) a.push({ p: [arr[i], arr[i + 1]], si: [0, 0], so: [0, 0] }); return a; }, []) }) },
          { type: 'fill', color: makeProp([1, 0.6, 0.2, 1]), opacity: makeProp(100), rule: 'nonzero' },
        ],
      });
    }
    comp.layers.unshift(l);
    app.sel = new Set([l.id]);
    app.markDirty();
    refreshAll();
  }

  // ---------------- properties ----------------
  function renderProps() {
    const el = $('propBody');
    el.innerHTML = '';
    const comp = app.activeComp();
    if (app.selNode) { renderNodeProps(el); return; }
    if (app.sel.size === 0) { el.innerHTML = '<div class="hint">未选择图层。在项目面板、时间轴或画布中点击选择。空工程时可点击左下按钮新建图层。</div>'; return; }
    if (app.sel.size > 1) { el.innerHTML = `<div class="hint">已选择 ${app.sel.size} 个图层（可 Ctrl+Shift+C 预合成）</div>`; return; }
    const layer = findLayer(comp, [...app.sel][0]);
    if (!layer) return;
    const h = document.createElement('div');
    h.className = 'kv';
    const ni = document.createElement('input');
    ni.type = 'text'; ni.value = layer.name;
    ni.onchange = () => { app.undo.push('rename'); layer.name = ni.value; app.markDirty(); refreshAll(); };
    h.appendChild(ni);
    const sw1 = document.createElement('button'); sw1.textContent = layer.enabled ? '👁' : '🚫'; sw1.title = '显示/隐藏';
    sw1.onclick = () => { app.undo.push('en'); layer.enabled = !layer.enabled; app.markDirty(); refreshAll(); };
    const sw2 = document.createElement('button'); sw2.textContent = layer.locked ? '🔒' : '🔓'; sw2.title = '锁定';
    sw2.onclick = () => { app.undo.push('lock'); layer.locked = !layer.locked; refreshAll(); };
    const sw3 = document.createElement('button'); sw3.textContent = '⧉'; sw3.title = '复制图层';
    sw3.onclick = () => { app.undo.push('dup'); const c = JSON.parse(JSON.stringify(layer)); c.id = 'id' + Math.random().toString(36).slice(2); c.name += ' 副本'; comp.layers.splice(comp.layers.indexOf(layer) + 1, 0, c); app.sel = new Set([c.id]); app.markDirty(); refreshAll(); };
    h.appendChild(sw1); h.appendChild(sw2); h.appendChild(sw3);
    el.appendChild(h);

    const tsec = sect(el, '变换');
    for (const [name, prop] of Object.entries(layer.transform)) propRow(tsec, name, prop, layer, 'transform.' + name);

    const lsec = sect(el, '图层');
    const kv = (label, val, cb) => {
      const r = document.createElement('div'); r.className = 'kv';
      const l = document.createElement('label'); l.textContent = label; r.appendChild(l);
      const i = document.createElement('input'); i.type = 'text'; i.value = val;
      i.onchange = () => { app.undo.push('lp'); cb(parseFloat(i.value) || 0); app.markDirty(); refreshAll(); };
      r.appendChild(i); lsec.appendChild(r);
    };
    kv('入点(s)', layer.inPoint, v => layer.inPoint = v);
    kv('出点(s)', layer.outPoint, v => layer.outPoint = v);
    kv('起始时间', layer.startTime, v => layer.startTime = v);
    kv('拉伸%', layer.stretch, v => layer.stretch = v);
    {
      const r = document.createElement('div'); r.className = 'kv';
      const l = document.createElement('label'); l.textContent = '混合模式'; r.appendChild(l);
      const s = document.createElement('select');
      for (const b of Object.keys(BLEND_NAMES)) { const o = document.createElement('option'); o.value = b; o.textContent = BLEND_NAMES[b]; if (layer.blendMode === b) o.selected = true; s.appendChild(o); }
      s.onchange = () => { app.undo.push('blend'); layer.blendMode = s.value; app.markDirty(); refreshAll(); };
      r.appendChild(s); lsec.appendChild(r);
    }
    {
      const r = document.createElement('div'); r.className = 'kv';
      const l = document.createElement('label'); l.textContent = '父级'; r.appendChild(l);
      const s = document.createElement('select');
      const none = document.createElement('option'); none.value = ''; none.textContent = '无'; s.appendChild(none);
      for (const o of comp.layers) { if (o.id === layer.id) continue; const op = document.createElement('option'); op.value = o.id; op.textContent = o.name; if (layer.parentId === o.id) op.selected = true; s.appendChild(op); }
      s.onchange = () => { app.undo.push('parent'); setParentPreserve(comp, layer, s.value || null); app.markDirty(); refreshAll(); };
      r.appendChild(s); lsec.appendChild(r);
    }
    {
      const r = document.createElement('div'); r.className = 'kv';
      const l = document.createElement('label'); l.textContent = '运动模糊'; r.appendChild(l);
      const c = document.createElement('input'); c.type = 'checkbox'; c.checked = layer.motionBlur;
      c.onchange = () => { app.undo.push('mb'); layer.motionBlur = c.checked; app.markDirty(); refreshAll(); };
      r.appendChild(c); lsec.appendChild(r);
    }
    // track matte
    {
      const r = document.createElement('div'); r.className = 'kv';
      const l = document.createElement('label'); l.textContent = '轨道遮罩'; r.appendChild(l);
      const s = document.createElement('select');
      const none = document.createElement('option'); none.value = ''; none.textContent = '无'; s.appendChild(none);
      const idx = comp.layers.indexOf(layer);
      if (idx > 0) {
        const above = comp.layers[idx - 1];
        for (const m of [['alpha', 'Alpha'], ['luma', '亮度'], ['alphaInv', 'Alpha反转'], ['lumaInv', '亮度反转']]) {
          const o = document.createElement('option'); o.value = m[0]; o.textContent = above.name + ' · ' + m[1];
          if (layer.trackMatteId === above.id && layer.trackMatteMode === m[0]) o.selected = true;
          s.appendChild(o);
        }
      }
      s.onchange = () => {
        app.undo.push('tm');
        if (!s.value) { layer.trackMatteId = null; }
        else { layer.trackMatteId = comp.layers[idx - 1].id; layer.trackMatteMode = s.value; }
        app.markDirty(); refreshAll();
      };
      r.appendChild(s); lsec.appendChild(r);
    }
    el.appendChild(lsec);

    renderContentProps(el, layer, comp);

    const msec = sect(el, '蒙版');
    layer.masks.forEach((m, i) => {
      const r = document.createElement('div'); r.className = 'kv';
      r.innerHTML = `<label>蒙版 ${i + 1} · ${m.mode}${m.inverted ? '·反转' : ''}</label>`;
      const fe = document.createElement('input'); fe.type = 'text'; fe.value = fmtVal(m.feather.v); fe.style.width = '40px'; fe.title = '羽化';
      fe.onchange = () => { app.undo.push('fe'); m.feather.v = parseFloat(fe.value) || 0; app.markDirty(); refreshAll(); };
      const inv = document.createElement('button'); inv.textContent = m.inverted ? '反转中' : '反转';
      inv.onclick = () => { app.undo.push('inv'); m.inverted = !m.inverted; app.markDirty(); refreshAll(); };
      const rm = document.createElement('button'); rm.textContent = '删';
      rm.onclick = () => { app.undo.push('rmmask'); layer.masks.splice(i, 1); app.markDirty(); refreshAll(); };
      r.appendChild(fe); r.appendChild(inv); r.appendChild(rm);
      msec.appendChild(r);
    });
    const addm = document.createElement('button'); addm.textContent = '+ 矩形蒙版';
    addm.onclick = () => {
      app.undo.push('addmask');
      layer.masks.push({ name: '蒙版' + (layer.masks.length + 1), mode: 'add', inverted: false, feather: makeProp(0), path: makeProp({ closed: true, pts: [{ p: [-200, -150], si: [0, 0], so: [0, 0] }, { p: [200, -150], si: [0, 0], so: [0, 0] }, { p: [200, 150], si: [0, 0], so: [0, 0] }, { p: [-200, 150], si: [0, 0], so: [0, 0] }] }) });
      app.markDirty(); refreshAll();
    };
    msec.appendChild(addm);

    const esec = sect(el, '效果');
    (layer.effects || []).forEach((ef, i) => {
      const r = document.createElement('div');
      r.innerHTML = `<b>${{ gaussianBlur: '高斯模糊', glow: '发光', dropShadow: '投影', hsl: '色相/饱和度/亮度' }[ef.type] || ef.type}</b> `;
      const en = document.createElement('button'); en.textContent = ef.enabled === false ? '关' : '开';
      en.onclick = () => { app.undo.push('ef'); ef.enabled = ef.enabled === false; app.markDirty(); refreshAll(); };
      const rm = document.createElement('button'); rm.textContent = '删';
      rm.onclick = () => { app.undo.push('rmef'); layer.effects.splice(i, 1); app.markDirty(); refreshAll(); };
      r.appendChild(en); r.appendChild(rm);
      esec.appendChild(r);
      for (const [pn, pp] of Object.entries(ef.params || {})) propRow(esec, '  ' + pn, pp, layer, `effects.${i}.params.${pn}`);
    });
    const addef = document.createElement('div'); addef.className = 'btnrow';
    for (const t of ['gaussianBlur', 'glow', 'dropShadow', 'hsl']) {
      const b = document.createElement('button');
      b.textContent = { gaussianBlur: '+高斯模糊', glow: '+发光', dropShadow: '+投影', hsl: '+HSL' }[t];
      b.onclick = () => {
        app.undo.push('addef');
        const params = t === 'gaussianBlur' ? { radius: makeProp(8) }
          : t === 'glow' ? { threshold: makeProp(50), radius: makeProp(14), intensity: makeProp(1), color: makeProp([1, 1, 1, 1]) }
          : t === 'dropShadow' ? { offset: makeProp([8, 8]), color: makeProp([0, 0, 0, 0.6]), blur: makeProp(6), opacity: makeProp(100) }
          : { hue: makeProp(0), saturation: makeProp(0), lightness: makeProp(0) };
        layer.effects.push({ type: t, enabled: true, params });
        app.markDirty(); refreshAll();
      };
      addef.appendChild(b);
    }
    esec.appendChild(addef);
  }
  function setParentPreserve(comp, layer, pid) {
    const ctx = makeCtx(app.project, comp, layer, app.time);
    const wm = worldMatrix(ctx, layer, app.time);
    layer.parentId = pid;
    if (pid) {
      const p = findLayer(comp, pid);
      const pctx = makeCtx(app.project, comp, p, app.time);
      const inv = window.__m4invert(worldMatrix(pctx, p, app.time));
      const local = window.__m4apply(inv, [wm[12], wm[13], wm[14]]);
      if (layer.transform.position.k) setKeyframe(layer.transform.position, app.time, local);
      else layer.transform.position.v = local;
    }
  }
  function renderContentProps(el, layer, comp) {
    const c = layer.content;
    if (layer.type === 'text') {
      const s = sect(el, '文字');
      const ta = document.createElement('textarea');
      ta.style.cssText = 'width:100%;height:56px;background:var(--bg3);color:var(--txt);border:1px solid var(--line);border-radius:4px;font:12px sans-serif;';
      ta.value = c.text;
      ta.onchange = () => { app.undo.push('text'); c.text = ta.value; app.markDirty(); refreshAll(); };
      s.appendChild(ta);
      propRow(s, '字号', c.fontSize, layer, 'content.fontSize');
      propRow(s, '行距', c.leading, layer, 'content.leading');
      propRow(s, '字距', c.tracking, layer, 'content.tracking');
      propRow(s, '颜色', c.color, layer, 'content.color');
      const al = document.createElement('div'); al.className = 'kv';
      al.innerHTML = '<label>对齐</label>';
      const sel = document.createElement('select');
      for (const a of ['left', 'center', 'right']) { const o = document.createElement('option'); o.value = a; o.textContent = { left: '左', center: '中', right: '右' }[a]; if (c.align === a) o.selected = true; sel.appendChild(o); }
      sel.onchange = () => { app.undo.push('al'); c.align = sel.value; app.markDirty(); refreshAll(); };
      al.appendChild(sel); s.appendChild(al);
      const an = document.createElement('button'); an.textContent = '+ 文字动画器 (按字/词/行)';
      an.onclick = () => {
        app.undo.push('an');
        c.animators.push({ selector: 'char', start: makeProp(0), end: makeProp(100), offset: makeProp(0), smoothness: makeProp(0), props: { position: makeProp([0, 0]), rotation: makeProp(0), scale: makeProp(100), opacity: makeProp(100) } });
        app.markDirty(); refreshAll();
      };
      s.appendChild(an);
      c.animators.forEach((a, i) => {
        const as = sect(s, `动画器 ${i + 1}`, false);
        const sr = document.createElement('div'); sr.className = 'kv';
        sr.innerHTML = '<label>范围</label>';
        const ss = document.createElement('select');
        for (const a2 of ['char', 'word', 'line']) { const o = document.createElement('option'); o.value = a2; o.textContent = { char: '字', word: '词', line: '行' }[a2]; if (a.selector === a2) o.selected = true; ss.appendChild(o); }
        ss.onchange = () => { app.undo.push('sel'); a.selector = ss.value; app.markDirty(); refreshAll(); };
        sr.appendChild(ss); as.appendChild(sr);
        for (const [pn, pp] of Object.entries(a.props)) propRow(as, pn, pp, layer, `content.animators.${i}.props.${pn}`);
        propRow(as, '起点%', a.start, layer, `content.animators.${i}.start`);
        propRow(as, '终点%', a.end, layer, `content.animators.${i}.end`);
        propRow(as, '偏移%', a.offset, layer, `content.animators.${i}.offset`);
        propRow(as, '软边%', a.smoothness, layer, `content.animators.${i}.smoothness`);
      });
    } else if (layer.type === 'geo3d') {
      const s = sect(el, '三维几何');
      const sr = document.createElement('div'); sr.className = 'kv';
      sr.innerHTML = '<label>来源</label>';
      const sel = document.createElement('select');
      for (const a of ['text', 'shape', 'node']) { const o = document.createElement('option'); o.value = a; o.textContent = { text: '文字', shape: '形状图层', node: '节点图' }[a]; if (c.source === a) o.selected = true; sel.appendChild(o); }
      sel.onchange = () => { app.undo.push('src'); c.source = sel.value; app.markDirty(); refreshAll(); };
      sr.appendChild(sel); s.appendChild(sr);
      if (c.source === 'text') {
        const r = document.createElement('div'); r.className = 'kv';
        const l = document.createElement('label'); l.textContent = '文字 (可换字)'; r.appendChild(l);
        const i = document.createElement('input'); i.type = 'text'; i.value = c.text;
        i.onchange = () => { app.undo.push('gtext'); c.text = i.value; app.markDirty(); refreshAll(); };
        r.appendChild(i); s.appendChild(r);
        propRow(s, '字号', c.fontSize, layer, 'content.fontSize');
      } else if (c.source === 'shape') {
        const rr = document.createElement('div'); rr.className = 'kv';
        rr.innerHTML = '<label>形状图层</label>';
        const sel2 = document.createElement('select');
        for (const o of comp.layers) { if (o.type !== 'shape') continue; const op = document.createElement('option'); op.value = o.id; op.textContent = o.name; if (c.shapeRefId === o.id) op.selected = true; sel2.appendChild(op); }
        sel2.onchange = () => { app.undo.push('gsr'); c.shapeRefId = sel2.value; app.markDirty(); refreshAll(); };
        rr.appendChild(sel2); s.appendChild(rr);
      } else if (c.source === 'node') {
        const hint = document.createElement('div'); hint.className = 'hint';
        hint.textContent = '在左侧「节点」视图编辑节点图';
        s.appendChild(hint);
      }
      propRow(s, '挤出深度', c.extrude, layer, 'content.extrude');
      propRow(s, '倒角', c.bevel, layer, 'content.bevel');
      {
        const r = document.createElement('div'); r.className = 'kv';
        const l = document.createElement('label'); l.textContent = '碰撞体'; r.appendChild(l);
        const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = !!c.collideWith;
        cb.onchange = () => { app.undo.push('cw'); c.collideWith = cb.checked; app.markDirty(); refreshAll(); };
        r.appendChild(cb); s.appendChild(r);
      }
      const ms = sect(s, '材质');
      for (const [pn, pp] of Object.entries(c.material)) propRow(ms, pn, pp, layer, 'content.material.' + pn);
      const ps = sect(s, '图钉 (几何变形)', false);
      (c.pins || []).forEach((p, i) => {
        const r = document.createElement('div'); r.className = 'kv';
        r.innerHTML = `<label>图钉 ${i + 1}</label>`;
        const rm = document.createElement('button'); rm.textContent = '删';
        rm.onclick = () => { app.undo.push('rmpin'); c.pins.splice(i, 1); app.markDirty(); refreshAll(); };
        r.appendChild(rm); ps.appendChild(r);
        propRow(ps, '基准点', p.base, layer, `content.pins.${i}.base`);
        propRow(ps, '位置', p.position, layer, `content.pins.${i}.position`);
        propRow(ps, '半径', p.radius, layer, `content.pins.${i}.radius`);
      });
      const ap = document.createElement('button'); ap.textContent = '+ 位置图钉';
      ap.onclick = () => { app.undo.push('addpin'); (c.pins = c.pins || []).push({ mode: 'position', base: makeProp([0, 0, 0]), position: makeProp([0, 0, 0]), rotation: makeProp(0), scale: makeProp(1), radius: makeProp(120) }); app.markDirty(); refreshAll(); };
      ps.appendChild(ap);
    } else if (layer.type === 'particle') {
      const s = sect(el, '粒子系统');
      const sr = document.createElement('div'); sr.className = 'kv';
      sr.innerHTML = '<label>发射源</label>';
      const sel = document.createElement('select');
      for (const a of ['point', 'curve', 'surface']) { const o = document.createElement('option'); o.value = a; o.textContent = { point: '点', curve: '曲线', surface: '几何表面' }[a]; if (c.source === a) o.selected = true; sel.appendChild(o); }
      sel.onchange = () => { app.undo.push('ps'); c.source = sel.value; app.markDirty(); refreshAll(); };
      sr.appendChild(sel); s.appendChild(sr);
      if (c.source !== 'point') {
        const rr = document.createElement('div'); rr.className = 'kv';
        rr.innerHTML = '<label>源图层</label>';
        const sel2 = document.createElement('select');
        for (const o of comp.layers) { if (!['geo3d', 'shape'].includes(o.type)) continue; const op = document.createElement('option'); op.value = o.id; op.textContent = o.name; if (c.sourceRefId === o.id) op.selected = true; sel2.appendChild(op); }
        sel2.onchange = () => { app.undo.push('psr'); c.sourceRefId = sel2.value; app.markDirty(); refreshAll(); };
        rr.appendChild(sel2); s.appendChild(rr);
      }
      for (const pn of ['rate', 'life', 'seed', 'speed', 'dirSpread', 'gravity', 'drag', 'sizeStart', 'sizeEnd', 'colorStart', 'colorEnd', 'opacityStart', 'opacityEnd', 'restitution', 'friction', 'trail', 'trailWidth'])
        if (c[pn]) propRow(s, pn, c[pn], layer, 'content.' + pn);
      const cr = document.createElement('div'); cr.className = 'kv';
      cr.innerHTML = '<label>碰撞</label>';
      const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = !!c.collide;
      cb.onchange = () => { app.undo.push('pc2'); c.collide = cb.checked; app.markDirty(); refreshAll(); };
      cr.appendChild(cb);
      const sel3 = document.createElement('select');
      for (const m of ['bounce', 'die', 'color']) { const o = document.createElement('option'); o.value = m; o.textContent = { bounce: '反弹', die: '消亡', color: '变色' }[m]; if (c.onCollide === m) o.selected = true; sel3.appendChild(o); }
      sel3.onchange = () => { app.undo.push('oc'); c.onCollide = sel3.value; app.markDirty(); refreshAll(); };
      cr.appendChild(sel3); s.appendChild(cr);
    } else if (layer.type === 'camera') {
      const s = sect(el, '摄像机');
      for (const [pn, pp] of Object.entries(c)) propRow(s, pn, pp, layer, 'content.' + pn);
    } else if (layer.type === 'light') {
      const s = sect(el, '灯光');
      const rr = document.createElement('div'); rr.className = 'kv';
      rr.innerHTML = '<label>类型</label>';
      const sel = document.createElement('select');
      for (const a of ['directional', 'point']) { const o = document.createElement('option'); o.value = a; o.textContent = { directional: '平行光', point: '点光源' }[a]; if (c.lightType === a) o.selected = true; sel.appendChild(o); }
      sel.onchange = () => { app.undo.push('lt'); c.lightType = sel.value; app.markDirty(); refreshAll(); };
      rr.appendChild(sel); s.appendChild(rr);
      for (const [pn, pp] of Object.entries(c)) if (pn !== 'lightType') propRow(s, pn, pp, layer, 'content.' + pn);
    } else if (layer.type === 'precomp') {
      const s = sect(el, '预合成');
      const rr = document.createElement('div'); rr.className = 'kv';
      rr.innerHTML = '<label>合成</label>';
      const sel = document.createElement('select');
      for (const o of app.project.comps) { const op = document.createElement('option'); op.value = o.id; op.textContent = o.name; if (c.compId === o.id) op.selected = true; sel.appendChild(op); }
      sel.onchange = () => { app.undo.push('pc'); c.compId = sel.value; app.markDirty(); refreshAll(); };
      rr.appendChild(sel); s.appendChild(rr);
      propRow(s, '时间重映射(s)', layer.timeRemap, layer, 'timeRemap');
    } else if (layer.type === 'audio') {
      const s = sect(el, '音色图层');
      const rr = document.createElement('div'); rr.className = 'kv';
      rr.innerHTML = '<label>音色</label>';
      const sel = document.createElement('select');
      for (const k of ['drone', 'hit', 'whoosh', 'pluck', 'chime']) { const o = document.createElement('option'); o.value = k; o.textContent = { drone: '持续嗡鸣', hit: '锤击', whoosh: '挥动', pluck: '拨弦', chime: '钟鸣' }[k]; if (c.kind === k) o.selected = true; sel.appendChild(o); }
      sel.onchange = () => { app.undo.push('au'); c.kind = sel.value; app.markDirty(); refreshAll(); };
      rr.appendChild(sel); s.appendChild(rr);
      propRow(s, '基频', c.baseFreq, layer, 'content.baseFreq');
      propRow(s, '增益', c.gain, layer, 'content.gain');
      propRow(s, '时长', c.dur, layer, 'content.dur');
      const ev = document.createElement('div'); ev.className = 'kv';
      ev.innerHTML = '<label>定点音效</label>';
      const addev = document.createElement('button'); addev.textContent = '+ 在当前时间加音效';
      addev.onclick = () => { app.undo.push('aev'); (c.events = c.events || []).push({ t: app.time, kind: 'hit', freq: 90, dur: 0.5, gain: 0.8 }); app.markDirty(); refreshAll(); };
      ev.appendChild(addev); s.appendChild(ev);
      (c.events || []).forEach((e, i) => {
        const r = document.createElement('div'); r.className = 'kv';
        r.innerHTML = `<label>${e.t.toFixed(2)}s · ${e.kind}</label>`;
        const rm = document.createElement('button'); rm.textContent = '删';
        rm.onclick = () => { app.undo.push('rvaev'); c.events.splice(i, 1); app.markDirty(); refreshAll(); };
        r.appendChild(rm); s.appendChild(r);
      });
    } else if (layer.type === 'shape') {
      const s = sect(el, '形状内容');
      const addbar = document.createElement('div'); addbar.className = 'btnrow';
      const mk = (type) => {
        const b = document.createElement('button'); b.textContent = type;
        b.onclick = () => {
          app.undo.push('shape');
          const g = { type: 'group', name: '组', transform: { position: makeProp([0, 0]), scale: makeProp([100, 100]), rotation: makeProp(0), opacity: makeProp(100) }, items: [] };
          if (type === '矩形' || type === '椭圆') {
            const pts = [];
            if (type === '矩形') pts.push([-80, -50], [80, -50], [80, 50], [-80, 50]);
            else { for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; pts.push([Math.cos(a) * 80, Math.sin(a) * 50]); } }
            g.items.push({ type: 'path', name: type, shape: makeProp({ closed: true, pts: pts.map(p => ({ p, si: [0, 0], so: [0, 0] })) }) });
            g.items.push({ type: 'fill', color: makeProp([1, 0.6, 0.2, 1]), opacity: makeProp(100), rule: 'nonzero' });
          } else if (type === '钢笔路径') {
            g.items.push({ type: 'path', name: '路径', shape: makeProp({ closed: false, pts: [{ p: [-100, 0], si: [0, 0], so: [30, 0] }, { p: [100, 0], si: [-30, 0], so: [0, 0] }] }) });
            g.items.push({ type: 'stroke', color: makeProp([1, 1, 1, 1]), width: makeProp(6), opacity: makeProp(100) });
          } else if (type === '修剪路径') g.items.push({ type: 'trim', start: makeProp(0), end: makeProp(100), offset: makeProp(0), mode: 'simultaneously' });
          else if (type === '重复器') g.items.push({ type: 'repeater', copies: makeProp(3), position: makeProp([40, 40]), scale: makeProp([100, 100]), rotation: makeProp(0), opacityStart: makeProp(100), opacityEnd: makeProp(100) });
          else if (type === '布尔') g.items.push({ type: 'merge', mode: 'union' });
          layer.content.items.push(g);
          app.markDirty(); refreshAll();
        };
        addbar.appendChild(b);
      };
      for (const t of ['矩形', '椭圆', '钢笔路径', '修剪路径', '重复器', '布尔']) mk(t);
      s.appendChild(addbar);
      layer.content.items.forEach((it, i) => {
        const r = document.createElement('div'); r.className = 'kv';
        r.innerHTML = `<label>${it.type === 'group' ? '▣ 组' : it.type} ${i + 1}</label>`;
        const rm = document.createElement('button'); rm.textContent = '删';
        rm.onclick = () => { app.undo.push('rmitem'); layer.content.items.splice(i, 1); app.markDirty(); refreshAll(); };
        r.appendChild(rm); s.appendChild(r);
        if (it.type === 'group') for (const [pn, pp] of Object.entries(it.transform)) propRow(s, '  ' + pn, pp, layer, `content.items.${i}.transform.${pn}`);
        if (it.type === 'path') {
          const b = document.createElement('button'); b.textContent = '在画布中编辑路径节点';
          b.onclick = () => { app.selPath = { layerId: layer.id, itemPath: `content.items.${i}` }; app.dirty = true; };
          const rr = document.createElement('div'); rr.className = 'kv'; rr.appendChild(b); s.appendChild(rr);
        }
        if (['trim', 'repeater', 'fill', 'stroke'].includes(it.type)) {
          for (const [pn, pp] of Object.entries(it)) if (pn !== 'type' && pp && typeof pp === 'object' && 'v' in pp) propRow(s, '  ' + pn, pp, layer, `content.items.${i}.${pn}`);
        }
        if (it.type === 'merge') {
          const rr = document.createElement('div'); rr.className = 'kv';
          rr.innerHTML = '<label>  布尔</label>';
          const sel = document.createElement('select');
          for (const m of [['union', '并集'], ['subtract', '差集'], ['intersect', '交集'], ['exclude', '排除']]) { const o = document.createElement('option'); o.value = m[0]; o.textContent = m[1]; if (it.mode === m[0]) o.selected = true; sel.appendChild(o); }
          sel.onchange = () => { app.undo.push('bm'); it.mode = sel.value; app.markDirty(); refreshAll(); };
          rr.appendChild(sel); s.appendChild(rr);
        }
      });
    }
  }
  function renderNodeProps(el) {
    const g = app.project.graphs[app.selNodeHost];
    const node = g && g.nodes.find(n => n.id === app.selNode);
    if (!node) { el.innerHTML = '<div class="hint">点击节点编辑参数</div>'; return; }
    const h = document.createElement('div');
    const { NODE_TYPES } = window.__nodes;
    h.innerHTML = `<b>${NODE_TYPES[node.type].name}</b>`;
    el.appendChild(h);
    for (const [pn, pp] of Object.entries(node.params)) {
      if (pp && typeof pp === 'object' && 'v' in pp) propRow(el, pn, pp, { id: node.id }, 'params.' + pn);
      else {
        const r = document.createElement('div'); r.className = 'kv';
        r.innerHTML = `<label>${pn}</label>`;
        const i = document.createElement('input'); i.type = 'text'; i.value = String(pp);
        i.onchange = () => { app.undo.push('np'); node.params[pn] = isNaN(+i.value) || i.value === '' ? i.value : +i.value; app.markDirty(); refreshAll(); };
        r.appendChild(i); el.appendChild(r);
      }
    }
  }

  // ---------------- timeline ----------------
  function t2x(t) { return t * app.tlZoom; }
  function x2t(x) { return x / app.tlZoom; }
  function renderTimeline() {
    const comp = app.activeComp();
    tlCanvas = $('tlCanvas');
    const right = $('tlRight');
    const w = right.clientWidth, h = Math.max(right.clientHeight, comp.layers.length * ROW_H + 60);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    tlCanvas.width = w * dpr; tlCanvas.height = h * dpr;
    tlCanvas.style.width = w + 'px'; tlCanvas.style.height = h + 'px';
    tlCtx = tlCanvas.getContext('2d');
    tlCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const ctx = tlCtx;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#1b1d22'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#22252c'; ctx.fillRect(0, 0, w, 20);
    ctx.fillStyle = '#8a8f9c'; ctx.font = '10px sans-serif';
    const step = app.tlZoom > 60 ? 1 / comp.fps : app.tlZoom > 20 ? 0.5 : 1;
    ctx.strokeStyle = '#33363f';
    for (let t = comp.workStart; t <= comp.workEnd + 1e-6; t += step) {
      const x = t2x(t);
      ctx.beginPath(); ctx.moveTo(x, 14); ctx.lineTo(x, 20); ctx.stroke();
      if (app.tlZoom > 18) ctx.fillText(t.toFixed(app.tlZoom > 60 ? 2 : 1), x + 2, 10);
    }
    ctx.fillStyle = 'rgba(76,194,255,0.08)';
    ctx.fillRect(t2x(comp.workStart), 20, t2x(comp.workEnd) - t2x(comp.workStart), h - 20);
    comp.layers.forEach((l, ri) => {
      const y = 20 + ri * ROW_H;
      ctx.fillStyle = app.sel.has(l.id) ? '#3a3325' : (ri % 2 ? '#1b1d22' : '#1e2026');
      ctx.fillRect(0, y, w, ROW_H);
      ctx.fillStyle = 'rgba(255,255,255,0.05)';
      ctx.fillRect(t2x(l.inPoint), y, Math.max(0, t2x(l.outPoint) - t2x(l.inPoint)), ROW_H);
      const props = collectProps(l);
      for (const { path, prop } of props) {
        if (!prop.k) continue;
        for (const k of prop.k) {
          const x = t2x(k.t);
          if (x < -5 || x > w + 5) continue;
          const s = selKf.some(s => s.layerId === l.id && s.path === path && Math.abs(s.t - k.t) < 1e-6);
          ctx.save();
          ctx.translate(x, y + ROW_H / 2);
          ctx.rotate(Math.PI / 4);
          const sz = s ? 5 : 3.5;
          ctx.fillStyle = s ? '#ffd28a' : '#ffb35c';
          ctx.fillRect(-sz / 2, -sz / 2, sz, sz);
          ctx.restore();
        }
      }
    });
    const px = t2x(app.time);
    ctx.strokeStyle = '#ff5c5c'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(px, 0); ctx.lineTo(px, h); ctx.stroke();
    ctx.fillStyle = '#ff5c5c';
    ctx.beginPath(); ctx.moveTo(px - 5, 0); ctx.lineTo(px + 5, 0); ctx.lineTo(px, 8); ctx.fill();
    // left rows
    const left = $('tlLeft');
    left.innerHTML = '';
    comp.layers.forEach((l, ri) => {
      const r = document.createElement('div');
      r.className = 'tl-row' + (app.sel.has(l.id) ? ' sel' : '');
      r.innerHTML = `<span class="sw ${l.enabled ? 'on' : ''}">${l.enabled ? '●' : '○'}</span><span class="nm">${icon(l.type)} ${l.name}</span>`;
      r.onclick = () => { app.sel = new Set([l.id]); app.selProp = null; refreshAll(); };
      left.appendChild(r);
    });
    $('tlSelInfo').textContent = selKf.length ? `已选 ${selKf.length} 个关键帧 (拖动移动 / Ctrl+C,V 复制粘贴 / Del 删除)` : '';
  }
  function tlMouse(e) {
    const comp = app.activeComp();
    if (!tlCanvas) return;
    const rect = tlCanvas.getBoundingClientRect();
    const x = e.clientX - rect.left + tlCanvas.parentElement.scrollLeft;
    const y = e.clientY - rect.top;
    if (e.type === 'mousedown' && e.target === tlCanvas) {
      const t = x2t(x);
      const ri = Math.floor((y - 20) / ROW_H);
      const layer = comp.layers[ri];
      if (layer) {
        if (!app.sel.has(layer.id)) app.sel = new Set([layer.id]);
        let hit = null;
        for (const { path, prop } of collectProps(layer)) {
          if (!prop.k) continue;
          for (const k of prop.k) if (Math.abs(t2x(k.t) - x) < 5 && Math.abs(y - (20 + ri * ROW_H + ROW_H / 2)) < 9) hit = { path, t: k.t };
        }
        if (hit) {
          if (!e.shiftKey) { selKf.length = 0; }
          selKf.push({ layerId: layer.id, path: hit.path, t: hit.t });
          tlDrag = { kind: 'kf', x0: x, t0: hit.t };
          app.undo.beginDrag('kfmove');
        } else {
          tlDrag = { kind: 'marquee', x0: x, y0: y, x1: x, y1: y };
        }
        refreshAll();
      } else {
        app.setTime(clamp(x2t(x), comp.workStart, comp.workEnd));
        tlDrag = { kind: 'scrub' };
        app.dirty = true;
      }
    } else if (e.type === 'mousemove' && tlDrag) {
      if (tlDrag.kind === 'kf') {
        let dt = x2t(x) - x2t(tlDrag.x0);
        if (app.snap) dt = Math.round(dt * comp.fps) / comp.fps;
        for (const s of selKf) {
          const l2 = findLayer(comp, s.layerId);
          const prop = getByPath(l2, s.path);
          if (!prop.k) continue;
          for (const k of prop.k) if (Math.abs(k.t - s.t) < 1e-6) k.t = Math.max(0, s.t + dt);
        }
        propSortAll();
        app.dirty = true;
        renderTimeline();
      } else if (tlDrag.kind === 'marquee') {
        tlDrag.x1 = x; tlDrag.y1 = y;
        renderTimeline();
        tlCtx.strokeStyle = '#4cc2ff';
        tlCtx.strokeRect(Math.min(tlDrag.x0, x), Math.min(tlDrag.y0, y), Math.abs(x - tlDrag.x0), Math.abs(y - tlDrag.y0));
      } else if (tlDrag.kind === 'scrub') {
        app.setTime(clamp(x2t(x), comp.workStart, comp.workEnd));
        app.dirty = true;
        renderTimeline();
      }
    } else if (e.type === 'mouseup' && tlDrag) {
      if (tlDrag.kind === 'kf') { app.undo.endDrag(); }
      if (tlDrag.kind === 'marquee') {
        selKf.length = 0;
        const x0 = Math.min(tlDrag.x0, tlDrag.x1), x1 = Math.max(tlDrag.x0, tlDrag.x1);
        const y0 = Math.min(tlDrag.y0, tlDrag.y1), y1 = Math.max(tlDrag.y0, tlDrag.y1);
        comp.layers.forEach((l, ri) => {
          const ry = 20 + ri * ROW_H;
          if (ry + ROW_H < y0 || ry > y1) return;
          for (const { path, prop } of collectProps(l)) {
            if (!prop.k) continue;
            for (const k of prop.k) if (t2x(k.t) >= x0 && t2x(k.t) <= x1) selKf.push({ layerId: l.id, path, t: k.t });
          }
        });
        refreshAll();
      }
      tlDrag = null;
    }
  }
  function propSortAll() {
    const comp = app.activeComp();
    for (const l of comp.layers) for (const { prop } of collectProps(l)) if (prop.k) prop.k.sort((a, b) => a.t - b.t);
  }

  // ---------------- graph editor ----------------
  function renderGraph() {
    const el = $('sideView');
    el.innerHTML = '<canvas class="nodeCanvas" id="graphCanvas"></canvas><div style="padding:2px 6px"><button id="gVal">值曲线</button> <button id="gSpd">速度曲线</button> <span class="hint">拖动菱形编辑关键帧; 表达式属性显示最终求值曲线</span></div>';
    const cv = $('graphCanvas');
    const w = el.clientWidth, h = Math.max(120, el.clientHeight - 26);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = w * dpr; cv.height = h * dpr; cv.style.width = w + 'px'; cv.style.height = h + 'px';
    const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ui._graph = { cv, ctx, w, h, mode: 'val' };
    $('gVal').onclick = () => { ui._graph.mode = 'val'; drawGraph(); };
    $('gSpd').onclick = () => { ui._graph.mode = 'spd'; drawGraph(); };
    drawGraph();
    cv.onmousedown = graphMouse;
    window.addEventListener('mousemove', graphMove);
    window.addEventListener('mouseup', () => { if (ui._gdrag) { app.undo.endDrag(); ui._gdrag = null; } });
  }
  function drawGraph() {
    const g = ui._graph; if (!g) return;
    const { ctx, w, h } = g;
    const comp = app.activeComp();
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#101114'; ctx.fillRect(0, 0, w, h);
    if (!app.selProp) { ctx.fillStyle = '#8a8f9c'; ctx.font = '12px sans-serif'; ctx.fillText('点击属性名打开该属性的曲线', 10, 20); return; }
    const layer = findLayer(comp, app.selProp.layerId);
    if (!layer) return;
    const prop = getByPath(layer, app.selProp.path);
    if (!prop) return;
    const ctxE = makeCtx(app.project, comp, layer, app.time);
    const N = 240;
    const vals = [];
    let vmin = Infinity, vmax = -Infinity;
    for (let i = 0; i <= N; i++) {
      const t = comp.workStart + (comp.workEnd - comp.workStart) * i / N;
      let v;
      if (g.mode === 'spd') {
        const h2 = 0.02;
        const a = evalProp(ctxE, prop, Math.max(0, t - h2)), b = evalProp(ctxE, prop, t + h2);
        v = scalarDiff(a, b) / (2 * h2);
      } else v = evalProp(ctxE, prop, t);
      vals.push(v);
      const s = Math.abs(Array.isArray(v) ? Math.hypot(...v) : v);
      vmin = Math.min(vmin, s); vmax = Math.max(vmax, s);
    }
    if (!(vmax > vmin)) { vmin = Math.min(vmin, 0); vmax = vmin + 1; }
    const pad = 24;
    const X = t => pad + (t - comp.workStart) / (comp.workEnd - comp.workStart) * (w - pad * 2);
    const Y = v => h - pad - (Math.abs(Array.isArray(v) ? Math.hypot(...v) : v) - vmin) / (vmax - vmin) * (h - pad * 2);
    ctx.strokeStyle = '#33363f';
    ctx.beginPath(); ctx.moveTo(pad, 5); ctx.lineTo(pad, h - pad); ctx.lineTo(w - 5, h - pad); ctx.stroke();
    ctx.fillStyle = '#8a8f9c'; ctx.font = '10px sans-serif';
    ctx.fillText(vmax.toFixed(1), 2, pad);
    ctx.fillText(vmin.toFixed(1), 2, h - pad + 8);
    ctx.strokeStyle = '#4cc2ff'; ctx.lineWidth = 1.5;
    ctx.beginPath();
    vals.forEach((v, i) => {
      const t = comp.workStart + (comp.workEnd - comp.workStart) * i / N;
      const x = X(t), y = Y(v);
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    });
    ctx.stroke();
    if (prop.k) {
      ctx.fillStyle = '#ffb35c';
      for (const k of prop.k) {
        const y = g.mode === 'val' ? Y(k.val) : h - pad;
        ctx.save(); ctx.translate(X(k.t), y); ctx.rotate(Math.PI / 4); ctx.fillRect(-4, -4, 8, 8); ctx.restore();
      }
    }
    ctx.strokeStyle = '#ff5c5c';
    ctx.beginPath(); ctx.moveTo(X(app.time), 0); ctx.lineTo(X(app.time), h); ctx.stroke();
    g.X = X; g.Y = Y; g.vmin = vmin; g.vmax = vmax;
  }
  function scalarDiff(a, b) { if (Array.isArray(a) || Array.isArray(b)) { const A = Array.isArray(a) ? a : [a], B = Array.isArray(b) ? b : [b]; return Math.hypot(...A.map((x, i) => x - (B[i] ?? 0))); } return Math.abs(a - b); }
  function graphMouse(e) {
    const g = ui._graph; if (!g || !app.selProp) return;
    const comp = app.activeComp();
    const layer = findLayer(comp, app.selProp.layerId);
    const prop = getByPath(layer, app.selProp.path);
    const r = g.cv.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    if (prop.k) {
      for (const k of prop.k) {
        if (Math.abs(g.X(k.t) - x) < 7 && Math.abs(g.Y(k.val) - y) < 9) {
          app.undo.beginDrag('graphedit');
          ui._gdrag = { k, x0: x, y0: y, t0: k.t, v0: Array.isArray(k.val) ? [...k.val] : k.val };
          return;
        }
      }
    }
  }
  function graphMove(e) {
    const g = ui._graph; if (!g || !ui._gdrag) return;
    const comp = app.activeComp();
    const layer = findLayer(comp, app.selProp.layerId);
    const prop = getByPath(layer, app.selProp.path);
    const r = g.cv.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    const k = ui._gdrag.k;
    const dt = (x - ui._gdrag.x0) / (g.w - 48) * (comp.workEnd - comp.workStart);
    const dv = -(y - ui._gdrag.y0) / (g.h - 48) * (g.vmax - g.vmin);
    k.t = Math.max(0, ui._gdrag.t0 + dt);
    if (Array.isArray(k.val)) k.val = ui._gdrag.v0.map(v => v + dv);
    else k.val = ui._gdrag.v0 + dv;
    app.markDirty();
    drawGraph();
  }

  // ---------------- side view ----------------
  function refreshSide() {
    document.querySelectorAll('#viewTabs .vt').forEach(b => b.classList.toggle('active', b.dataset.view === app.sideView));
    if (app.sideView === 'graph') renderGraph();
    else if (app.sideView === 'nodes') ui.renderNodesPanel();
    else $('sideView').innerHTML = '<div class="hint">「合成」视图：画布中显示锚点、控制点、运动路径、光源与摄像机等辅助元素，可直接拖动编辑。滚轮缩放，中键拖动平移。</div>';
  }

  // ---------------- misc ----------------
  function renderTimecode() {
    const comp = app.activeComp();
    $('timecode').textContent = fmtTime(app.time, comp.fps) + `  ${app.time.toFixed(2)}s`;
    $('viewerInfo').textContent = `${comp.name} · ${comp.width}×${comp.height} @${comp.fps}fps · ${app.renderer && app.renderer.mode3d ? '3D 摄像机' : '2D 正交'}`;
  }
  function fitView() {
    const comp = app.activeComp();
    const w = $('glcanvas').clientWidth || 800, h = $('glcanvas').clientHeight || 450;
    app.view.zoom = Math.min(w / comp.width, h / comp.height) * 0.98;
    app.view.pan = [0, 0];
  }
  function refreshAll() {
    renderCompTabs();
    renderProjectTree();
    renderProps();
    renderTimeline();
    refreshSide();
    renderTimecode();
    app.dirty = true;
  }

  // expose for view module
  ui.selKf = selKf;
  ui.refreshAll = () => { fitView(); refreshAll(); };
  ui.refreshSide = refreshSide;
  ui.renderTimeline = renderTimeline;
  ui.renderTimecode = renderTimecode;
  ui.drawGraph = drawGraph;
  ui.flash = (msg) => { const el = $('tlSelInfo'); el.textContent = msg; setTimeout(() => { if (el.textContent === msg) el.textContent = ''; }, 2200); };
  ui.fitView = fitView;
  ui.getKfClip = () => kfClip;
  ui.setKfClip = (v) => { kfClip = v; };
  ui.tlState = () => ({ tlDrag });
  ui.setTlDrag = (d) => { tlDrag = d; };

  // wire toolbar
  $('btnPlay').onclick = () => { app.playing = !app.playing; $('btnPlay').textContent = app.playing ? '⏸' : '▶'; };
  $('btnPrevF').onclick = () => { app.setTime(app.time - 1 / app.activeComp().fps); app.dirty = true; };
  $('btnNextF').onclick = () => { app.setTime(app.time + 1 / app.activeComp().fps); app.dirty = true; };
  $('btnPrevKf').onclick = () => jumpKf(-1);
  $('btnNextKf').onclick = () => jumpKf(1);
  $('tglLoop').onchange = (e) => app.loop = e.target.checked;
  $('tglSnap').onchange = (e) => app.snap = e.target.checked;
  $('tlZoom').oninput = (e) => { app.tlZoom = +e.target.value; renderTimeline(); };
  $('viewZoom').onchange = (e) => {
    if (e.target.value === 'fit') fitView();
    else app.view.zoom = parseFloat(e.target.value) / 100;
    app.dirty = true;
  };
  document.querySelectorAll('#viewTabs .vt').forEach(b => b.onclick = () => { app.sideView = b.dataset.view; refreshSide(); });
  const tlC = $('tlCanvas');
  tlC.addEventListener('mousedown', tlMouse);
  window.addEventListener('mousemove', tlMouse);
  window.addEventListener('mouseup', tlMouse);
  window.addEventListener('resize', () => { app.dirty = true; });

  function jumpKf(dir) {
    const comp = app.activeComp();
    let best = null;
    for (const l of comp.layers) {
      for (const { prop } of collectProps(l)) {
        if (!prop.k) continue;
        for (const k of prop.k) {
          if (dir > 0 ? k.t > app.time + 1e-6 && (best === null || k.t < best) : k.t < app.time - 1e-6 && (best === null || k.t > best)) best = k.t;
        }
      }
    }
    if (best !== null) { app.setTime(best); app.dirty = true; }
  }

  attachView(app, ui);
  return ui;
}
