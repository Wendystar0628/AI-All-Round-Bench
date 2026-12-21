// ui_view.js — viewer overlay gizmos + direct manipulation + node editor + shortcuts
import { findLayer, setKeyframe, removeKeyframe, makeComp, makeLayer } from './model.js';
import { evalProp, makeCtx, worldMatrix, keyframeValueAt, positionPath } from './eval.js';
import { m4apply, clamp, deg } from './util.js';
import { collectProps, getByPath, $ } from './ui_core.js';
import { NODE_TYPES, makeNode } from './nodes.js';

export function attachView(app, ui) {
  const overlay = $('overlay');
  let octx = null;
  let drag = null;

  // ---------- overlay drawing ----------
  function drawOverlay() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = overlay.clientWidth, h = overlay.clientHeight;
    if (!w || !h) return;
    if (overlay.width !== w * dpr || overlay.height !== h * dpr) { overlay.width = w * dpr; overlay.height = h * dpr; }
    octx = overlay.getContext('2d');
    octx.setTransform(dpr, 0, 0, dpr, 0, 0);
    octx.clearRect(0, 0, w, h);
    const comp = app.activeComp();
    const R = app.renderer;
    if (!R) return;
    if ($('tglGrid').checked && !R.mode3d) {
      octx.strokeStyle = 'rgba(255,255,255,0.05)';
      const step = 100 * app.view.zoom;
      const ox = (w / 2 + app.view.pan[0] + comp.width / 2 * app.view.zoom) % step;
      const oy = (h / 2 + app.view.pan[1] + comp.height / 2 * app.view.zoom) % step;
      for (let x = ox; x < w; x += step) { octx.beginPath(); octx.moveTo(x, 0); octx.lineTo(x, h); octx.stroke(); }
      for (let y = oy; y < h; y += step) { octx.beginPath(); octx.moveTo(0, y); octx.lineTo(w, y); octx.stroke(); }
    }
    for (const l of comp.layers) {
      if (!l.enabled) continue;
      const ctx = makeCtx(app.project, comp, l, app.time);
      const wm = worldMatrix(ctx, l, app.time);
      const pos = [wm[12], wm[13], wm[14]];
      const sp = R.project(pos);
      if (sp[2] > 1) continue;
      if (l.type === 'camera') {
        octx.strokeStyle = '#4cc2ff';
        octx.strokeRect(sp[0] - 13, sp[1] - 9, 26, 18);
        octx.beginPath(); octx.moveTo(sp[0] - 6, sp[1] - 9); octx.lineTo(sp[0], sp[1] - 18); octx.lineTo(sp[0] + 6, sp[1] - 9); octx.stroke();
        octx.fillStyle = '#4cc2ff'; octx.font = '11px sans-serif';
        octx.fillText('🎥 ' + l.name, sp[0] + 16, sp[1] - 10);
        // view cone to poi
        const poi = evalProp(ctx, l.content.pointOfInterest, app.time);
        const tp = R.project(m4apply(wm, poi));
        octx.strokeStyle = 'rgba(76,194,255,0.35)';
        octx.setLineDash([3, 4]);
        octx.beginPath(); octx.moveTo(sp[0], sp[1]); octx.lineTo(tp[0], tp[1]); octx.stroke();
        octx.setLineDash([]);
        continue;
      }
      if (l.type === 'light') {
        octx.strokeStyle = '#ffe08a';
        octx.beginPath(); octx.arc(sp[0], sp[1], 6, 0, 7); octx.stroke();
        for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; octx.beginPath(); octx.moveTo(sp[0] + Math.cos(a) * 8, sp[1] + Math.sin(a) * 8); octx.lineTo(sp[0] + Math.cos(a) * 12, sp[1] + Math.sin(a) * 12); octx.stroke(); }
        octx.fillStyle = '#ffe08a'; octx.font = '11px sans-serif';
        octx.fillText('☀ ' + l.name + (l.content.lightType === 'point' ? '·点' : '·平行'), sp[0] + 14, sp[1] - 8);
        continue;
      }
      if (!['shape', 'text', 'geo3d', 'particle', 'null', 'precomp'].includes(l.type)) continue;
      const sel = app.sel.has(l.id);
      // motion path
      if (sel && l.transform.position.k && l.transform.position.k.length > 1) {
        const pp = positionPath(ctx, l);
        if (pp) {
          octx.strokeStyle = 'rgba(255,179,92,0.75)';
          octx.setLineDash([4, 4]);
          octx.beginPath();
          pp.forEach((p, i) => {
            const s = R.project(m4apply(wm, p.p));
            i ? octx.lineTo(s[0], s[1]) : octx.moveTo(s[0], s[1]);
          });
          octx.stroke();
          octx.setLineDash([]);
          pp.forEach(p => {
            const s = R.project(m4apply(wm, p.p));
            octx.fillStyle = '#ffb35c';
            octx.fillRect(s[0] - 3, s[1] - 3, 6, 6);
          });
        }
      }
      if (sel) {
        if (l.type === 'shape' || l.type === 'text' || l.type === 'precomp') {
          const r = computeLayerBBox(l);
          if (r) {
            const c = [[r.x0, r.y0], [r.x1, r.y0], [r.x1, r.y1], [r.x0, r.y1]].map(p => R.project(m4apply(wm, [p[0], p[1], 0])));
            octx.strokeStyle = '#ffb35c';
            octx.beginPath();
            c.forEach((p, i) => i ? octx.lineTo(p[0], p[1]) : octx.moveTo(p[0], p[1]));
            octx.closePath(); octx.stroke();
          }
        }
        if (l.type === 'geo3d') {
          octx.strokeStyle = '#ffb35c';
          octx.strokeRect(sp[0] - 14, sp[1] - 14, 28, 28);
        }
        const anchorW = m4apply(wm, evalProp(ctx, l.transform.anchor, app.time));
        const sa = R.project(anchorW);
        octx.strokeStyle = '#fff';
        octx.beginPath(); octx.arc(sa[0], sa[1], 4, 0, 7); octx.stroke();
        octx.beginPath(); octx.moveTo(sa[0] - 8, sa[1]); octx.lineTo(sa[0] + 8, sa[1]); octx.moveTo(sa[0], sa[1] - 8); octx.lineTo(sa[0], sa[1] + 8); octx.stroke();
        const sp2 = R.project(pos);
        octx.fillStyle = '#4cc2ff';
        octx.fillRect(sp2[0] - 4, sp2[1] - 4, 8, 8);
        const rot = evalProp(ctx, l.transform.rotation, app.time);
        const ra = (Array.isArray(rot) ? rot[2] : rot) || 0;
        const rr = 34;
        octx.strokeStyle = 'rgba(76,194,255,0.55)';
        octx.beginPath(); octx.arc(sp2[0], sp2[1], rr, 0, 7); octx.stroke();
        const hx = sp2[0] + Math.cos(deg(ra - 90)) * rr, hy = sp2[1] + Math.sin(deg(ra - 90)) * rr;
        octx.fillStyle = '#4cc2ff';
        octx.beginPath(); octx.arc(hx, hy, 4, 0, 7); octx.fill();
        octx.fillStyle = '#d7dae2'; octx.font = '11px sans-serif';
        octx.fillText(l.name, sp2[0] + 10, sp2[1] - 10);
        // path vertices
        if (app.selPath && app.selPath.layerId === l.id && l.type === 'shape') {
          const item = getByPath(l, app.selPath.itemPath);
          const pathItem = item && item.items && item.items.find(i => i.type === 'path');
          if (pathItem) {
            const path = pathItem.shape.k ? keyframeValueAt(pathItem.shape, app.time) : pathItem.shape.v;
            if (path && path.pts) {
              octx.fillStyle = '#7dff8a';
              path.pts.forEach(v => {
                const s = R.project(m4apply(wm, [v.p[0], v.p[1], 0]));
                octx.fillRect(s[0] - 3.5, s[1] - 3.5, 7, 7);
              });
            }
          }
        }
      } else {
        octx.fillStyle = 'rgba(215,218,226,0.45)'; octx.font = '11px sans-serif';
        octx.fillText(l.name, sp[0] + 8, sp[1] - 6);
      }
    }
  }
  function computeLayerBBox(l) {
    const comp = app.activeComp();
    const ctx = makeCtx(app.project, comp, l, app.time);
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    if (l.type === 'shape') {
      (function walk(items) {
        for (const it of items) {
          if (it.type === 'group') walk(it.items);
          else if (it.type === 'path') {
            const p = evalProp(ctx, it.shape, app.time);
            if (p && p.pts) for (const v of p.pts) { x0 = Math.min(x0, v.p[0]); y0 = Math.min(y0, v.p[1]); x1 = Math.max(x1, v.p[0]); y1 = Math.max(y1, v.p[1]); }
          }
        }
      })(l.content.items);
    } else if (l.type === 'text') {
      const fs = evalProp(ctx, l.content.fontSize, app.time) || 100;
      const n = [...l.content.text].length || 1;
      x0 = -fs * n / 2; x1 = fs * n / 2; y0 = -fs * 0.8; y1 = fs * 0.4;
    } else if (l.type === 'geo3d') {
      const fs = l.content.source === 'text' ? (evalProp(ctx, l.content.fontSize, app.time) || 300) : 200;
      x0 = -fs / 2; x1 = fs / 2; y0 = -fs / 2; y1 = fs / 2;
    } else if (l.type === 'precomp') {
      const sub = app.project.comps.find(c => c.id === l.content.compId);
      if (sub) { x0 = -sub.width / 2; x1 = sub.width / 2; y0 = -sub.height / 2; y1 = sub.height / 2; }
    } else { x0 = -16; x1 = 16; y0 = -16; y1 = 16; }
    if (x0 > x1) return null;
    return { x0, y0, x1, y1 };
  }

  // ---------- overlay mouse ----------
  function dotP(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function subP(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function planeHit(R, x, y, through) {
    const ray = R.unproject(x, y);
    const t = dotP(subP(through, ray.o), [0, 0, -1]) / (dotP(ray.d, [0, 0, -1]) || 1e-9);
    return [ray.o[0] + ray.d[0] * t, ray.o[1] + ray.d[1] * t, through[2]];
  }
  function overlayMouse(e) {
    const comp = app.activeComp();
    const R = app.renderer;
    const rect = overlay.getBoundingClientRect();
    const x = e.clientX - rect.left, y = e.clientY - rect.top;
    if (e.type === 'mousedown') {
      if (e.button === 1) { drag = { kind: 'pan', x0: x, y0: y, pan: [...app.view.pan] }; e.preventDefault(); return; }
      if (e.button !== 0) return;
      for (const id of [...app.sel].reverse()) {
        const l = findLayer(comp, id);
        if (!l || l.locked) continue;
        const ctx = makeCtx(app.project, comp, l, app.time);
        const wm = worldMatrix(ctx, l, app.time);
        const pos = [wm[12], wm[13], wm[14]];
        const sp = R.project(pos);
        if (Math.hypot(x - sp[0], y - sp[1]) < 9) { drag = { kind: 'move', layer: l, last: pos }; app.undo.beginDrag('mv' + l.id); return; }
        const anchorW = m4apply(wm, evalProp(ctx, l.transform.anchor, app.time));
        const sa = R.project(anchorW);
        if (Math.hypot(x - sa[0], y - sa[1]) < 8) { drag = { kind: 'anchor', layer: l, a0: [...evalProp(ctx, l.transform.anchor, app.time)] }; app.undo.beginDrag('an' + l.id); return; }
        const rot = evalProp(ctx, l.transform.rotation, app.time);
        const ra = (Array.isArray(rot) ? rot[2] : rot) || 0;
        const hx = sp[0] + Math.cos(deg(ra - 90)) * 34, hy = sp[1] + Math.sin(deg(ra - 90)) * 34;
        if (Math.hypot(x - hx, y - hy) < 8) { drag = { kind: 'rot', layer: l, cx: sp[0], cy: sp[1] }; app.undo.beginDrag('rt' + l.id); return; }
        if (app.selPath && app.selPath.layerId === l.id && l.type === 'shape') {
          const item = getByPath(l, app.selPath.itemPath);
          const pathItem = item && item.items && item.items.find(i => i.type === 'path');
          if (pathItem) {
            const path = pathItem.shape.k ? keyframeValueAt(pathItem.shape, app.time) : pathItem.shape.v;
            if (path && path.pts) {
              for (let i = 0; i < path.pts.length; i++) {
                const s = R.project(m4apply(wm, [path.pts[i].p[0], path.pts[i].p[1], 0]));
                if (Math.hypot(x - s[0], y - s[1]) < 8) { drag = { kind: 'vtx', layer: l, prop: pathItem.shape, vi: i }; app.undo.beginDrag('vx' + l.id); return; }
              }
            }
          }
        }
      }
      for (let i = 0; i < comp.layers.length; i++) {
        const l = comp.layers[i];
        if (!l.enabled || !['shape', 'text', 'geo3d', 'particle', 'null', 'precomp'].includes(l.type)) continue;
        const ctx = makeCtx(app.project, comp, l, app.time);
        const wm = worldMatrix(ctx, l, app.time);
        const bb = computeLayerBBox(l);
        if (!bb) continue;
        const c = [[bb.x0, bb.y0], [bb.x1, bb.y1]].map(p => R.project(m4apply(wm, [p[0], p[1], 0])));
        const bx0 = Math.min(c[0][0], c[1][0]), bx1 = Math.max(c[0][0], c[1][0]);
        const by0 = Math.min(c[0][1], c[1][1]), by1 = Math.max(c[0][1], c[1][1]);
        if (x >= bx0 - 4 && x <= bx1 + 4 && y >= by0 - 4 && y <= by1 + 4) {
          app.sel = e.shiftKey ? new Set([...app.sel, l.id]) : new Set([l.id]);
          app.selProp = null;
          ui.refreshAll();
          return;
        }
      }
      drag = { kind: 'marquee', x0: x, y0: y };
    } else if (e.type === 'mousemove' && drag) {
      if (drag.kind === 'pan') {
        app.view.pan = [drag.pan[0] + x - drag.x0, drag.pan[1] + y - drag.y0];
        app.dirty = true;
      } else if (drag.kind === 'move') {
        const l = drag.layer;
        const ctx = makeCtx(app.project, comp, l, app.time);
        const wm = worldMatrix(ctx, l, app.time);
        const cur = [wm[12], wm[13], wm[14]];
        const hit = planeHit(R, x, y, cur);
        const dh = [hit[0] - drag.last[0], hit[1] - drag.last[1], 0];
        const prop = l.transform.position;
        const v = evalProp(ctx, prop, app.time);
        const nv = [v[0] + dh[0], v[1] + dh[1], v[2] || 0];
        if (prop.k && prop.k.length) setKeyframe(prop, app.time, nv);
        else prop.v = nv;
        drag.last = hit;
        app.markDirty(); ui.renderTimecode();
        drawOverlay();
      } else if (drag.kind === 'anchor') {
        const l = drag.layer;
        const ctx = makeCtx(app.project, comp, l, app.time);
        const wm = worldMatrix(ctx, l, app.time);
        const hit = planeHit(R, x, y, m4apply(wm, drag.a0));
        const inv = window.__m4invert(wm);
        const local = window.__m4apply(inv, hit);
        const prop = l.transform.anchor;
        if (prop.k && prop.k.length) setKeyframe(prop, app.time, local);
        else prop.v = local;
        // keep on-screen position: shift position by anchor delta
        const d = [local[0] - drag.a0[0], local[1] - drag.a0[1], 0];
        const posProp = l.transform.position;
        const pv = evalProp(ctx, posProp, app.time);
        const nv = [pv[0] + d[0], pv[1] + d[1], pv[2] || 0];
        if (posProp.k && posProp.k.length) setKeyframe(posProp, app.time, nv);
        else posProp.v = nv;
        drag.a0 = [...local];
        app.markDirty(); drawOverlay();
      } else if (drag.kind === 'rot') {
        const l = drag.layer;
        const a = Math.atan2(y - drag.cy, x - drag.cx) * 180 / Math.PI + 90;
        const prop = l.transform.rotation;
        const v = evalProp(makeCtx(app.project, comp, l, app.time), prop, app.time);
        const nv = Array.isArray(v) ? [v[0] || 0, v[1] || 0, a] : [0, 0, a];
        if (prop.k && prop.k.length) setKeyframe(prop, app.time, nv);
        else prop.v = nv;
        app.markDirty(); drawOverlay();
      } else if (drag.kind === 'vtx') {
        const l = drag.layer;
        const ctx = makeCtx(app.project, comp, l, app.time);
        const wm = worldMatrix(ctx, l, app.time);
        const cur = evalProp(ctx, drag.prop, app.time);
        const vp = cur.pts[drag.vi].p;
        const wp = m4apply(wm, [vp[0], vp[1], 0]);
        const hit = planeHit(R, x, y, wp);
        const inv = window.__m4invert(wm);
        const local = window.__m4apply(inv, hit);
        cur.pts[drag.vi].p = [local[0], local[1]];
        if (drag.prop.k && drag.prop.k.length) setKeyframe(drag.prop, app.time, cur);
        else drag.prop.v = cur;
        app.markDirty(); drawOverlay();
      } else if (drag.kind === 'marquee') {
        drag.x1 = x; drag.y1 = y;
        drawOverlay();
        octx.strokeStyle = '#4cc2ff';
        octx.strokeRect(Math.min(drag.x0, x), Math.min(drag.y0, y), Math.abs(x - drag.x0), Math.abs(y - drag.y0));
      }
    } else if (e.type === 'mouseup' && drag) {
      if (['move', 'anchor', 'rot', 'vtx'].includes(drag.kind)) app.undo.endDrag();
      if (drag.kind === 'marquee' && drag.x1 !== undefined) {
        const x0 = Math.min(drag.x0, drag.x1), x1 = Math.max(drag.x0, drag.x1);
        const y0 = Math.min(drag.y0, drag.y1), y1 = Math.max(drag.y0, drag.y1);
        const ns = new Set();
        for (const l of comp.layers) {
          if (!['shape', 'text', 'geo3d', 'particle', 'null', 'precomp'].includes(l.type) || !l.enabled) continue;
          const ctx = makeCtx(app.project, comp, l, app.time);
          const wm = worldMatrix(ctx, l, app.time);
          const bb = computeLayerBBox(l);
          if (!bb) continue;
          const c = [[bb.x0, bb.y0], [bb.x1, bb.y1]].map(p => R.project(m4apply(wm, [p[0], p[1], 0])));
          const bx0 = Math.min(c[0][0], c[1][0]), bx1 = Math.max(c[0][0], c[1][0]);
          const by0 = Math.min(c[0][1], c[1][1]), by1 = Math.max(c[0][1], c[1][1]);
          if (bx1 >= x0 && bx0 <= x1 && by1 >= y0 && by0 <= y1) ns.add(l.id);
        }
        app.sel = e.shiftKey ? new Set([...app.sel, ...ns]) : ns;
        ui.refreshAll();
      }
      drag = null;
    } else if (e.type === 'wheel') {
      e.preventDefault();
      const f = e.deltaY < 0 ? 1.2 : 1 / 1.2;
      app.view.zoom = clamp(app.view.zoom * f, 0.05, 40);
      app.dirty = true;
    }
  }
  overlay.addEventListener('mousedown', overlayMouse);
  window.addEventListener('mousemove', overlayMouse);
  window.addEventListener('mouseup', overlayMouse);
  overlay.addEventListener('wheel', overlayMouse, { passive: false });
  overlay.addEventListener('contextmenu', e => e.preventDefault());

  // ---------- node editor panel ----------
  ui.renderNodesPanel = function () {
    const el = $('sideView');
    el.innerHTML = '';
    const comp = app.activeComp();
    const host = [...app.sel].map(id => findLayer(comp, id)).find(l => l && l.type === 'geo3d' && l.content.source === 'node')
      || comp.layers.find(l => l.type === 'geo3d' && l.content.source === 'node');
    if (!host) {
      el.innerHTML = '<div class="hint">选择一个「来源=节点图」的三维几何图层来编辑节点图。(在属性面板把来源改为「节点图」)</div>';
      return;
    }
    app.selNodeHost = host.content.graphId;
    if (!host.content.graphId) {
      app.undo.push('mkgraph');
      const g = window.__nodes.makeGraph();
      host.content.graphId = g.id;
      app.project.graphs[g.id] = g;
    }
    const g = app.project.graphs[host.content.graphId];
    app.selNodeHost = host.content.graphId;
    const bar = document.createElement('div');
    bar.className = 'btnrow';
    bar.style.padding = '4px';
    for (const [t, def] of Object.entries(NODE_TYPES)) {
      const b = document.createElement('button');
      b.textContent = def.name;
      b.onclick = () => {
        app.undo.push('addnode');
        const n = makeNode(t, 40 + Math.random() * 220, 60 + Math.random() * 160);
        g.nodes.push(n);
        app.selNode = n.id;
        app.markDirty(); ui.refreshAll();
      };
      bar.appendChild(b);
    }
    const enc = document.createElement('button');
    enc.textContent = '封装选中为组';
    enc.onclick = () => {
      app.undo.push('encap');
      const sel = g.nodes.filter(n => app.selNodes && app.selNodes.has(n.id));
      if (sel.length < 2) { ui.flash('框选/点选多个节点后再封装'); return; }
      const sub = window.__nodes.makeGraph();
      sub.nodes = sel;
      const gn = { id: 'grp' + Math.random().toString(36).slice(2, 7), type: 'group', x: 300, y: 200, params: { graphId: sub.id }, inputs: {}, sub };
      app.project.graphs[sub.id] = sub;
      g.nodes = g.nodes.filter(n => !app.selNodes.has(n.id)).concat([gn]);
      app.markDirty(); ui.refreshAll();
    };
    bar.appendChild(enc);
    el.appendChild(bar);
    const cv = document.createElement('canvas');
    cv.className = 'nodeCanvas';
    el.appendChild(cv);
    const w = el.clientWidth, h = Math.max(160, el.clientHeight - 44);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = w * dpr; cv.height = h * dpr; cv.style.width = w + 'px'; cv.style.height = h + 'px';
    const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ui._nodes = { cv, ctx, w, h, g };
    drawNodes();
    let ndrag = null;
    cv.onmousedown = (e) => {
      const r = cv.getBoundingClientRect();
      const x = e.clientX - r.left, y = e.clientY - r.top;
      for (const n of g.nodes) {
        const def = NODE_TYPES[n.type] || { outs: [], ins: [] };
        for (let i = 0; i < def.outs.length; i++) {
          if (Math.hypot(x - (n.x + 150), y - (n.y + 16 + i * 15)) < 7) { ndrag = { kind: 'wire', from: n, port: def.outs[i].id }; return; }
        }
      }
      for (let i = g.nodes.length - 1; i >= 0; i--) {
        const n = g.nodes[i];
        if (x >= n.x && x <= n.x + 150 && y >= n.y && y <= n.y + 50) {
          app.selNode = n.id;
          ndrag = { kind: 'move', node: n, x0: x, y0: y, nx: n.x, ny: n.y };
          app.undo.beginDrag('nmove');
          ui.refreshAll();
          return;
        }
      }
      for (const n of g.nodes) {
        const def = NODE_TYPES[n.type] || { ins: [] };
        for (let i = 0; i < def.ins.length; i++) {
          if (Math.hypot(x - (n.x + 2), y - (n.y + 16 + i * 15)) < 8) {
            const pid = def.ins[i].id;
            if (e.button === 2 && n.inputs[pid]) {
              app.undo.push('unwire');
              delete n.inputs[pid];
              app.markDirty(); ui.refreshAll();
            }
            return;
          }
        }
      }
      app.selNode = null;
      ui.refreshAll();
    };
    cv.onmousemove = (e) => {
      if (!ndrag) return;
      const r = cv.getBoundingClientRect();
      const x = e.clientX - r.left, y = e.clientY - r.top;
      if (ndrag.kind === 'move') {
        ndrag.node.x = ndrag.nx + x - ndrag.x0;
        ndrag.node.y = ndrag.ny + y - ndrag.y0;
        drawNodes();
      } else if (ndrag.kind === 'wire') {
        let target = null;
        for (const n of g.nodes) {
          if (n === ndrag.from) continue;
          const def = NODE_TYPES[n.type] || { ins: [] };
          for (let i = 0; i < def.ins.length; i++) {
            if (Math.hypot(x - (n.x + 2), y - (n.y + 16 + i * 15)) < 9) target = { node: n, port: def.ins[i].id };
          }
        }
        drawNodes();
        ctx.strokeStyle = target ? '#ffd28a' : '#ffb35c';
        ctx.beginPath(); ctx.moveTo(ndrag.from.x + 150, ndrag.from.y + 24); ctx.lineTo(x, y); ctx.stroke();
        if (target) {
          app.undo.push('wire');
          target.node.inputs[target.port] = { node: ndrag.from.id, port: ndrag.port };
          ndrag = null;
          app.markDirty(); ui.refreshAll();
        }
      }
    };
    window.addEventListener('mouseup', () => { if (ndrag && ndrag.kind === 'move') app.undo.endDrag(); if (ndrag && ndrag.kind === 'wire') ndrag = null; });
    cv.oncontextmenu = (e) => e.preventDefault();
  };
  function drawNodes() {
    const nd = ui._nodes; if (!nd) return;
    const { ctx, w, h, g } = nd;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#101114'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(76,194,255,0.8)';
    for (const n of g.nodes) {
      for (const [port, c] of Object.entries(n.inputs)) {
        const src = g.nodes.find(x => x.id === c.node);
        if (!src) continue;
        ctx.beginPath(); ctx.moveTo(src.x + 150, src.y + 24); ctx.lineTo(n.x + 4, n.y + 24); ctx.stroke();
      }
    }
    for (const n of g.nodes) {
      const def = NODE_TYPES[n.type] || { name: n.type, outs: [], ins: [] };
      const sel = app.selNode === n.id;
      ctx.fillStyle = sel ? '#3a3325' : '#22252c';
      ctx.strokeStyle = sel ? '#ffb35c' : '#33363f';
      roundRect(ctx, n.x, n.y, 150, 50, 6);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#d7dae2'; ctx.font = '11px sans-serif';
      ctx.fillText(def.name, n.x + 8, n.y + 15);
      ctx.fillStyle = '#8a8f9c'; ctx.font = '9px sans-serif';
      ctx.fillText('出:' + def.outs.map(o => o.name).join(' '), n.x + 8, n.y + 28);
      ctx.fillText('入:' + def.ins.map(o => o.name).join(' '), n.x + 8, n.y + 40);
      (def.outs || []).forEach((o, i) => { ctx.fillStyle = '#ffb35c'; ctx.beginPath(); ctx.arc(n.x + 150, n.y + 16 + i * 15, 4, 0, 7); ctx.fill(); });
      (def.ins || []).forEach((o, i) => { ctx.fillStyle = '#4cc2ff'; ctx.beginPath(); ctx.arc(n.x + 2, n.y + 16 + i * 15, 4, 0, 7); ctx.fill(); });
    }
  }
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }

  // ---------- keyboard ----------
  window.addEventListener('keydown', (e) => {
    const tag = document.activeElement && document.activeElement.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    const comp = app.activeComp();
    const k = e.key.toLowerCase();
    if (e.code === 'Space') { e.preventDefault(); app.playing = !app.playing; $('btnPlay').textContent = app.playing ? '⏸' : '▶'; }
    else if (e.key === 'F9') {
      e.preventDefault();
      app.undo.push('f9');
      for (const s of ui.selKf) {
        const l = findLayer(comp, s.layerId);
        const prop = getByPath(l, s.path);
        const kk = prop.k && prop.k.find(x => Math.abs(x.t - s.t) < 1e-6);
        if (kk) { kk.ot = { type: 'bezier', x: 0.42, y: 1 }; kk.it = { type: 'bezier', x: 0.58, y: 0 }; }
      }
      app.markDirty(); ui.refreshAll();
    }
    else if ((e.ctrlKey || e.metaKey) && k === 'z' && !e.shiftKey) { e.preventDefault(); if (app.undo.undo()) ui.refreshAll(); }
    else if ((e.ctrlKey || e.metaKey) && (k === 'y' || (e.shiftKey && k === 'z'))) { e.preventDefault(); if (app.undo.redo()) ui.refreshAll(); }
    else if ((e.ctrlKey || e.metaKey) && k === 's') { e.preventDefault(); $('btnSave').click(); }
    else if ((e.ctrlKey || e.metaKey) && e.shiftKey && k === 'c') { e.preventDefault(); precompose(app, ui); }
    else if ((e.ctrlKey || e.metaKey) && k === 'c' && ui.selKf.length) { ui.setKfClip(JSON.parse(JSON.stringify(ui.selKf))); ui.flash('已复制关键帧'); }
    else if ((e.ctrlKey || e.metaKey) && k === 'v' && ui.getKfClip()) {
      app.undo.push('kfpaste');
      const clip = ui.getKfClip();
      const t0 = clip[0].t;
      for (const s of clip) {
        const l = findLayer(comp, s.layerId);
        if (!l) continue;
        const prop = getByPath(l, s.path);
        const kk = prop.k && prop.k.find(x => Math.abs(x.t - s.t) < 1e-6);
        if (kk) setKeyframe(prop, app.time + (s.t - t0), kk.val);
      }
      app.markDirty(); ui.refreshAll();
    }
    else if (e.key === 'Delete' || e.key === 'Backspace') {
      if (ui.selKf.length) {
        e.preventDefault();
        app.undo.push('kfdel');
        for (const s of ui.selKf) {
          const l = findLayer(comp, s.layerId);
          if (l) removeKeyframe(getByPath(l, s.path), s.t);
        }
        ui.selKf.length = 0;
        app.markDirty(); ui.refreshAll();
      } else if (app.sel.size) {
        e.preventDefault();
        app.undo.push('dellayer');
        comp.layers = comp.layers.filter(l => !app.sel.has(l.id));
        app.sel.clear();
        app.markDirty(); ui.refreshAll();
      }
    }
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      app.setTime(app.time + (e.key === 'ArrowRight' ? 1 : -1) / comp.fps);
      app.dirty = true;
    }
    else if (e.key === ',') jumpKf(app, -1);
    else if (e.key === '.') jumpKf(app, 1);
    else if (e.key === 'Home') { app.setTime(comp.workStart); app.dirty = true; }
    else if (e.key === '[') { app.setTime(app.time - 1 / comp.fps); app.dirty = true; }
    else if (e.key === ']') { app.setTime(app.time + 1 / comp.fps); app.dirty = true; }
  });
  function jumpKf(app, dir) {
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
  function precompose(app, ui) {
    const comp = app.activeComp();
    const sel = comp.layers.filter(l => app.sel.has(l.id));
    if (!sel.length) { ui.flash('先选择要预合成的图层'); return; }
    app.undo.push('precomp');
    const sub = makeComp('预合成 ' + (app.project.comps.length), comp.width, comp.height, comp.fps, comp.duration);
    const ids = new Set(sel.map(l => l.id));
    sub.layers = comp.layers.filter(l => ids.has(l.id)).map(l => { const c = JSON.parse(JSON.stringify(l)); c.parentId = null; return c; });
    app.project.comps.push(sub);
    const pl = makeLayer('precomp', '预合成: ' + sel.map(l => l.name).join(', ').slice(0, 20));
    pl.content.compId = sub.id;
    pl.inPoint = comp.workStart; pl.outPoint = comp.workEnd;
    const idx = comp.layers.findIndex(l => ids.has(l.id));
    comp.layers.splice(idx, sel.length, pl);
    app.sel = new Set([pl.id]);
    app.markDirty(); ui.refreshAll();
  }

  ui.drawOverlay = drawOverlay;
}
