// Interactive Visual Procedural Node Graph Editor
// Supports: pan/zoom, create/connect/disconnect/branch/duplicate/delete/encapsulate node groups,
// color-coded typed ports (scalar/vector/color/path/geometry/field), and live result inspection!

import { PORT_TYPES } from '../model/schema.js';
import {
  NODE_CATALOG,
  createNode,
  getNodePorts,
  describeNodeResult,
  evaluateNodeGraph,
  invalidateNodeCache,
  encapsulateNodesAsGroup,
} from '../geom/nodes.js';
import { BUNDLED_FONTS } from '../geom/font.js';
import { createId } from '../core/id.js';
import { escapeHtml } from './projectPanel.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
}

const QUICK_ADD_NODES = [
  'textSource', 'shapeSource', 'presetSolid', 'scalar', 'vector', 'color',
  'pathTrim', 'pathRepeater', 'pathBoolean', 'pathMorph',
  'extrude', 'transformGeo', 'mergeGeo', 'fieldNode', 'fieldBlend', 'deformGeo', 'geoOutput',
];

export class NodeEditorController {
  constructor(app) {
    this.app = app;
    this.wrap = document.getElementById('node-canvas-wrap');
    this.edgesSvg = document.getElementById('node-edges-svg');
    this.cardsLayer = document.getElementById('node-cards-layer');
    this.addBar = document.getElementById('node-add-bar');
    this.inspectorBody = document.getElementById('node-inspector-body');

    this.panX = 16;
    this.panY = 8;
    this.zoom = 0.64;
    this.selectedIds = new Set();
    this.dragState = null;
    this.wireDrag = null;

    this._initToolbar();
    this._bindEvents();
  }

  _initToolbar() {
    this.addBar.innerHTML = '';
    for (const type of QUICK_ADD_NODES) {
      const def = NODE_CATALOG[type];
      const b = document.createElement('button');
      b.className = 'mini-btn';
      b.textContent = def.label;
      b.title = `添加节点：${def.label} (${def.category})`;
      b.onclick = () => {
        const comp = this.app.getActiveComp();
        if (!comp) return;
        this.app.history.pushBefore(this.app.project, `添加节点 ${def.label}`);
        const n = createNode(type, (-this.panX + 260) / this.zoom + (Math.random() - 0.5) * 40, (-this.panY + 120) / this.zoom + (Math.random() - 0.5) * 30);
        comp.nodeGraph.nodes.push(n);
        this.selectedIds = new Set([n.id]);
        invalidateNodeCache();
        this.render();
        this.app.compositor.invalidateAllCaches();
        this.app.renderNow(false);
      };
      this.addBar.appendChild(b);
    }

    document.getElementById('btn-node-dup').onclick = () => this.duplicateSelected();
    document.getElementById('btn-node-group').onclick = () => this.groupSelected();
    document.getElementById('btn-node-del').onclick = () => this.deleteSelected();
    document.getElementById('btn-node-reset-view').onclick = () => { this.panX = 16; this.panY = 8; this.zoom = 0.64; this.render(); };
  }

  _bindEvents() {
    this.wrap.addEventListener('pointerdown', (e) => {
      if (e.target === this.wrap || e.target === this.edgesSvg || e.target === this.cardsLayer) {
        if (e.button === 0) {
          this.dragState = { kind: 'pan', startX: e.clientX, startY: e.clientY, origPX: this.panX, origPY: this.panY };
          if (!e.shiftKey) {
            this.selectedIds.clear();
            this.render();
          }
        }
      }
    });
    this.wrap.addEventListener('wheel', (e) => {
      e.preventDefault();
      const next = Math.max(0.4, Math.min(1.8, this.zoom * (e.deltaY < 0 ? 1.08 : 0.92)));
      this.zoom = next;
      this.render();
    }, { passive: false });

    window.addEventListener('pointermove', (e) => this._onMove(e));
    window.addEventListener('pointerup', (e) => this._onUp(e));
  }

  render() {
    const comp = this.app.getActiveComp();
    if (!comp) return;
    if (!comp.nodeGraph) comp.nodeGraph = { nodes: [], edges: [] };
    const graph = comp.nodeGraph;
    const evalRes = evaluateNodeGraph(graph, this.app.project, comp, this.app.currentTime);

    this.cardsLayer.style.transform = `translate(${this.panX}px, ${this.panY}px) scale(${this.zoom})`;
    this.cardsLayer.innerHTML = '';

    const portPositions = new Map(); // `${nodeId}:${dir}:${portId}` -> { x, y, type }

    for (const node of graph.nodes) {
      const ports = getNodePorts(node, this.app.project);
      const isSel = this.selectedIds.has(node.id);
      const err = evalRes.errors.get(node.id);
      const summary = evalRes.summaries.get(node.id) || '';

      const card = document.createElement('div');
      card.className = `node-card${isSel ? ' selected' : ''}${err ? ' error' : ''}`;
      card.style.left = `${node.x}px`;
      card.style.top = `${node.y}px`;
      card.setAttribute('data-node-id', node.id);

      const head = document.createElement('div');
      head.className = 'node-card-head';
      head.innerHTML = `<span>${escapeHtml(node.name)}</span><span style="font-size:9px;color:var(--text-2)">${escapeHtml(NODE_CATALOG[node.type]?.category || '')}</span>`;
      head.onpointerdown = (e) => {
        e.stopPropagation();
        if (!e.shiftKey && !this.selectedIds.has(node.id)) {
          this.selectedIds = new Set([node.id]);
        } else if (e.shiftKey) {
          this.selectedIds.add(node.id);
        }
        this.app.history.beginTransaction(this.app.project, `移动节点 ${node.name}`);
        this.dragState = {
          kind: 'moveNodes',
          startX: e.clientX, startY: e.clientY,
          items: graph.nodes.filter((n) => this.selectedIds.has(n.id)).map((n) => ({ n, ox: n.x, oy: n.y })),
        };
        this.render();
      };

      const body = document.createElement('div');
      body.className = 'node-card-body';

      const inCol = document.createElement('div');
      inCol.className = 'node-ports-col';
      ports.inputs.forEach((p, idx) => {
        const row = document.createElement('div');
        row.className = 'node-port-row in';
        const dot = document.createElement('div');
        dot.className = 'port-dot in';
        dot.style.background = PORT_TYPES[p.type]?.color || '#94a3b8';
        dot.title = `输入：${p.label} (${PORT_TYPES[p.type]?.label || p.type})`;
        dot.setAttribute('data-port-dir', 'in');
        dot.setAttribute('data-node-id', node.id);
        dot.setAttribute('data-port-id', p.id);
        dot.setAttribute('data-port-type', p.type);
        row.append(dot, document.createTextNode(p.label));
        inCol.appendChild(row);
        portPositions.set(`${node.id}:in:${p.id}`, { x: node.x, y: node.y + 39 + idx * 21, type: p.type });
      });

      const outCol = document.createElement('div');
      outCol.className = 'node-ports-col';
      ports.outputs.forEach((p, idx) => {
        const row = document.createElement('div');
        row.className = 'node-port-row out';
        const dot = document.createElement('div');
        dot.className = 'port-dot out';
        dot.style.background = PORT_TYPES[p.type]?.color || '#94a3b8';
        dot.title = `输出：${p.label} (${PORT_TYPES[p.type]?.label || p.type}) — 拖动连线`;
        dot.onpointerdown = (e) => {
          e.stopPropagation();
          this.wireDrag = { fromNode: node.id, fromPort: p.id, type: p.type, curX: e.clientX, curY: e.clientY };
        };
        row.append(document.createTextNode(p.label), dot);
        outCol.appendChild(row);
        portPositions.set(`${node.id}:out:${p.id}`, { x: node.x + 176, y: node.y + 39 + idx * 21, type: p.type });
      });

      body.append(inCol, outCol);

      const foot = document.createElement('div');
      foot.className = 'node-card-foot';
      foot.style.color = err ? '#fda4af' : 'var(--text-2)';
      foot.textContent = err ? `错误: ${err}` : summary;
      foot.title = err || summary;

      card.append(head, body, foot);
      card.onclick = (e) => {
        e.stopPropagation();
        if (!e.shiftKey) this.selectedIds = new Set([node.id]);
        this.renderInspector(node, evalRes);
      };
      this.cardsLayer.appendChild(card);
    }

    // Draw Edges in SVG in canvas coordinates
    this.edgesSvg.innerHTML = '';
    const g = svgEl('g', { transform: `translate(${this.panX},${this.panY}) scale(${this.zoom})` });
    for (const edge of graph.edges) {
      const a = portPositions.get(`${edge.fromNode}:out:${edge.fromPort}`);
      const b = portPositions.get(`${edge.toNode}:in:${edge.toPort}`);
      if (!a || !b) continue;
      const dx = Math.max(48, Math.abs(b.x - a.x) * 0.5);
      const d = `M${a.x},${a.y} C${a.x + dx},${a.y} ${b.x - dx},${b.y} ${b.x},${b.y}`;
      const col = PORT_TYPES[a.type]?.color || '#94a3b8';
      g.appendChild(svgEl('path', { d, fill: 'none', stroke: col, 'stroke-width': 2.2, opacity: 0.88 }));
      const hit = svgEl('path', { d, fill: 'none', stroke: 'transparent', 'stroke-width': 12, class: 'edge-hit' });
      const title = svgEl('title');
      title.textContent = '点击断开连线';
      hit.appendChild(title);
      hit.onclick = (e) => {
        e.stopPropagation();
        this.app.history.pushBefore(this.app.project, '断开节点连线');
        comp.nodeGraph.edges = comp.nodeGraph.edges.filter((x) => x.id !== edge.id);
        invalidateNodeCache();
        this.app.compositor.invalidateAllCaches();
        this.render();
        this.app.renderNow(false);
      };
      g.appendChild(hit);
    }

    // Live pending wire preview
    if (this.wireDrag) {
      const a = portPositions.get(`${this.wireDrag.fromNode}:out:${this.wireDrag.fromPort}`);
      const rect = this.wrap.getBoundingClientRect();
      if (a) {
        const bx = (this.wireDrag.curX - rect.left - this.panX) / this.zoom;
        const by = (this.wireDrag.curY - rect.top - this.panY) / this.zoom;
        const dx = Math.max(40, Math.abs(bx - a.x) * 0.5);
        g.appendChild(svgEl('path', {
          d: `M${a.x},${a.y} C${a.x + dx},${a.y} ${bx - dx},${by} ${bx},${by}`,
          fill: 'none', stroke: PORT_TYPES[this.wireDrag.type]?.color || '#fbbf24', 'stroke-width': 2, 'stroke-dasharray': '5 3',
        }));
      }
    }
    this.edgesSvg.appendChild(g);

    const firstSel = graph.nodes.find((n) => this.selectedIds.has(n.id));
    this.renderInspector(firstSel || null, evalRes);
  }

  renderInspector(node, evalRes) {
    const body = this.inspectorBody;
    body.innerHTML = '';
    if (!node) {
      body.innerHTML = '<div style="color:var(--text-2);font-size:11px;padding:6px 0">请选择节点查看或修改参数。<br>拖动输出端口圆点至输入端口可建立连接（支持一对多分发）；点击连线可断开。</div>';
      return;
    }

    const head = document.createElement('div');
    head.style.cssText = 'display:flex;justify-content:space-between;align-items:baseline;gap:6px;margin-bottom:3px';
    head.innerHTML = `<div style="font-weight:700;font-size:11.5px;color:var(--text-0);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(node.name)}</div>
      <div style="color:var(--cyan);font-size:9.5px;white-space:nowrap;flex-shrink:0">${escapeHtml(evalRes.summaries.get(node.id) || '已就绪')}</div>`;
    body.appendChild(head);

    // List direct AND downstream indirect consumers referencing this node in the comp!
    const comp = this.app.getActiveComp();
    if (comp) {
      const consumers = [];
      const linkedSolidIds = new Set();
      for (const l of comp.layers) {
        if (l.solid3dData?.source?.nodeId === node.id) {
          consumers.push(`显示/变形: ${l.name}`);
          linkedSolidIds.add(l.id);
        }
        if (l.shapeData?.linkTextNodeId === node.id) consumers.push(`书写轮廓: ${l.name}`);
        for (const em of l.particleData?.emitters || []) {
          if (em.sourceNodeId === node.id) consumers.push(`粒子发射: ${l.name}`);
        }
      }
      if (linkedSolidIds.size) {
        for (const l of comp.layers) {
          if (l.type !== 'particle') continue;
          for (const em of l.particleData?.emitters || []) {
            if (linkedSolidIds.has(em.sourceLayerId)) consumers.push(`表面发射: ${l.name}`);
          }
          for (const col of l.particleData?.collisions || []) {
            if (linkedSolidIds.has(col.layerId)) consumers.push(`碰撞体: ${l.name}`);
          }
        }
      }
      if (consumers.length) {
        const cDiv = document.createElement('div');
        cDiv.style.cssText = 'font-size:9px;color:var(--green);background:rgba(52,211,153,0.08);border:1px solid rgba(52,211,153,0.28);border-radius:4px;padding:2px 5px;line-height:1.3';
        cDiv.textContent = `下游：${[...new Set(consumers)].join(' · ')}`;
        body.appendChild(cDiv);
      }
    }

    // Live 2D/3D Geometry / Path Preview Thumbnail Canvas! (supports group nodes with out_0 ports!)
    const nodeOut = evalRes.outputs.get(node.id) || {};
    const previewVal = nodeOut.geo || nodeOut.path || nodeOut.out || Object.values(nodeOut).find((v) => v && (v.positions?.length || (Array.isArray(v) && v[0]?.pts)));
    if (previewVal && (previewVal.positions?.length || (Array.isArray(previewVal) && previewVal[0]?.pts))) {
      const pv = document.createElement('canvas');
      pv.width = 216;
      pv.height = 50;
      pv.style.cssText = 'width:100%;height:50px;background:#090c12;border:1px solid var(--border);border-radius:4px;display:block;flex-shrink:0;margin-bottom:3px';
      const pctx = pv.getContext('2d');
      pctx.clearRect(0, 0, pv.width, pv.height);
      if (Array.isArray(previewVal) && previewVal[0]?.pts) {
        // 2D Path preview
        let mnX = Infinity, mnY = Infinity, mxX = -Infinity, mxY = -Infinity;
        for (const poly of previewVal) {
          for (const [x, y] of poly.pts) {
            if (x < mnX) mnX = x; if (x > mxX) mxX = x;
            if (y < mnY) mnY = y; if (y > mxY) mxY = y;
          }
        }
        const sc = Math.min((pv.width - 20) / Math.max(1, mxX - mnX), (pv.height - 16) / Math.max(1, mxY - mnY));
        const cx = (mnX + mxX) * 0.5, cy = (mnY + mxY) * 0.5;
        pctx.strokeStyle = '#fbbf24';
        pctx.lineWidth = 1.4;
        pctx.beginPath();
        for (const poly of previewVal) {
          poly.pts.forEach(([x, y], idx) => {
            const sx = pv.width * 0.5 + (x - cx) * sc;
            const sy = pv.height * 0.5 - (y - cy) * sc;
            if (idx === 0) pctx.moveTo(sx, sy); else pctx.lineTo(sx, sy);
          });
          if (poly.closed !== false) pctx.closePath();
        }
        pctx.stroke();
      } else if (previewVal.positions?.length) {
        // Lightweight isometric 3D wireframe preview
        const b = previewVal.bounds;
        const sizeMax = Math.max(1, b.size[0], b.size[1], b.size[2]);
        const sc = Math.min(pv.width - 24, pv.height - 16) / sizeMax * 0.92;
        const pos = previewVal.positions, idx = previewVal.indices;
        const cosY = Math.cos(0.45), sinY = Math.sin(0.45);
        const cosX = Math.cos(0.28), sinX = Math.sin(0.28);
        const proj = (i) => {
          const x = pos[i] - b.center[0], y = pos[i + 1] - b.center[1], z = pos[i + 2] - b.center[2];
          const rx = x * cosY + z * sinY;
          const rz = -x * sinY + z * cosY;
          const ry = y * cosX - rz * sinX;
          return [pv.width * 0.5 + rx * sc, pv.height * 0.5 - ry * sc];
        };
        pctx.strokeStyle = 'rgba(251,146,60,0.48)';
        pctx.lineWidth = 0.7;
        pctx.beginPath();
        const stride = Math.max(3, Math.floor(idx.length / 900) * 3);
        for (let t = 0; t < idx.length; t += stride) {
          const a = proj(idx[t] * 3), c = proj(idx[t + 1] * 3), d = proj(idx[t + 2] * 3);
          pctx.moveTo(a[0], a[1]); pctx.lineTo(c[0], c[1]); pctx.lineTo(d[0], d[1]); pctx.closePath();
        }
        pctx.stroke();
      }
      body.appendChild(pv);
    }

    // Typed port legend & live evaluated values for current node
    const nodePorts = getNodePorts(node, this.app.project);
    if (nodePorts.inputs.length || nodePorts.outputs.length) {
      const portBox = document.createElement('div');
      portBox.style.cssText = 'display:flex;flex-direction:column;gap:1px;font-size:9px;line-height:1.25;border:1px solid var(--border);border-radius:4px;padding:3px 5px;background:rgba(15,19,28,0.65);margin-bottom:3px';
      const inEdgeMap = new Map();
      if (comp?.nodeGraph?.edges) {
        for (const e of comp.nodeGraph.edges) {
          if (e.toNode === node.id) inEdgeMap.set(e.toPort, e);
        }
      }
      for (const ip of nodePorts.inputs) {
        const edge = inEdgeMap.get(ip.id);
        const srcVal = edge ? evalRes.outputs.get(edge.fromNode)?.[edge.fromPort] : undefined;
        const valText = edge ? describeNodeResult(srcVal) : '未连接（默认）';
        const row = document.createElement('div');
        row.style.cssText = 'display:flex;justify-content:space-between;gap:4px;color:var(--text-2)';
        const col = PORT_TYPES[ip.type]?.color || '#94a3b8';
        row.innerHTML = `<span style="color:${col}">● 入:${escapeHtml(ip.label)}</span><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:118px" title="${escapeHtml(valText)}">${escapeHtml(valText)}</span>`;
        portBox.appendChild(row);
      }
      for (const op of nodePorts.outputs) {
        const outVal = nodeOut[op.id];
        const valText = describeNodeResult(outVal);
        const row = document.createElement('div');
        row.style.cssText = 'display:flex;justify-content:space-between;gap:4px;color:var(--text-1)';
        const col = PORT_TYPES[op.type]?.color || '#94a3b8';
        row.innerHTML = `<span style="color:${col}">● 出:${escapeHtml(op.label)}</span><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:118px" title="${escapeHtml(valText)}">${escapeHtml(valText)}</span>`;
        portBox.appendChild(row);
      }
      body.appendChild(portBox);
    }

    const p = node.params || (node.params = {});
    const onParamChange = (key, val) => {
      this.app.history.pushBefore(this.app.project, `修改节点 ${node.name}`);
      p[key] = val;
      invalidateNodeCache();
      this.app.compositor.invalidateAllCaches();
      this.render();
      this.app.renderNow(false);
    };

    const mkField = (label, el) => {
      const r = document.createElement('div');
      r.className = 'prop-row';
      const l = document.createElement('span');
      l.className = 'prop-lbl';
      l.style.width = '64px';
      l.style.minWidth = '64px';
      l.textContent = label;
      const c = document.createElement('div');
      c.className = 'prop-controls';
      c.appendChild(el);
      r.append(l, c);
      body.appendChild(r);
    };

    for (const [k, v] of Object.entries(p)) {
      if (k === 'groupId') continue;
      if (k === 'axis') {
        if (p.fieldType !== 'vortex') continue;
        const ax = Array.isArray(v) ? v : [0, 1, 0];
        const curKey = ax[0] > 0.5 ? 'x' : ax[2] > 0.5 ? 'z' : 'y';
        const s = document.createElement('select'); s.className = 'sel-inp';
        [['y', 'Y 轴'], ['z', 'Z 轴'], ['x', 'X 轴']].forEach(([ov, ol]) => {
          const o = document.createElement('option'); o.value = ov; o.textContent = ol;
          if (curKey === ov) o.selected = true;
          s.appendChild(o);
        });
        s.onchange = () => onParamChange('axis', s.value === 'x' ? [1, 0, 0] : s.value === 'z' ? [0, 0, 1] : [0, 1, 0]);
        mkField('旋涡轴', s);
        continue;
      }
      if (k === 'fontId') {
        const s = document.createElement('select');
        s.className = 'sel-inp';
        for (const f of BUNDLED_FONTS) {
          const o = document.createElement('option');
          o.value = f.id; o.textContent = f.name;
          if (v === f.id) o.selected = true;
          s.appendChild(o);
        }
        s.onchange = () => onParamChange(k, s.value);
        mkField('字体', s);
      } else if (k === 'mode' || k === 'kind' || k === 'preset' || k === 'fieldType' || k === 'blendMode') {
        const map = {
          mode: [['union', '并集'], ['difference', '差集'], ['intersect', '交集'], ['xor', '异或']],
          kind: [['rect', '矩形'], ['ellipse', '椭圆'], ['polygon', '多边形']],
          preset: [['box', '立方体'], ['ring', '圆环'], ['gear', '齿轮'], ['sphere', '球体'], ['cylinder', '圆柱'], ['anvil', '铁砧'], ['hammer', '锻锤'], ['plane', '平面']],
          fieldType: [['distance', '距离衰减'], ['noise', '噪波扰动'], ['vortex', '旋涡场']],
          blendMode: [['add', '叠加'], ['multiply', '倍增'], ['max', '取最大值']],
        };
        const s = document.createElement('select');
        s.className = 'sel-inp';
        for (const [ov, ol] of map[k] || []) {
          const o = document.createElement('option');
          o.value = ov; o.textContent = ol;
          if (v === ov) o.selected = true;
          s.appendChild(o);
        }
        s.onchange = () => onParamChange(k, s.value);
        mkField(k === 'mode' ? '运算' : k === 'fieldType' ? '场类型' : '类型', s);
      } else if (typeof v === 'number') {
        const i = document.createElement('input');
        i.type = 'number';
        i.className = 'num-inp';
        i.step = Math.abs(v) < 1 ? '0.01' : '1';
        i.value = v;
        i.onchange = () => {
          const nv = parseFloat(i.value);
          if (Number.isFinite(nv)) onParamChange(k, nv);
        };
        const labels = { value: '数值', fontSize: '字号', tracking: '字距', lineHeight: '行距', width: '宽度', height: '高度', depth: '厚度', radius: '半径', sides: '边数', strength: '强度', falloff: '衰减指数', frequency: '频率', start: '起点%', end: '终点%', offset: '偏移', copies: '副本数', offsetX: 'X偏移', offsetY: 'Y偏移', rotation: '旋转', scale: '缩放', bevelSize: '倒角宽', bevelThickness: '倒角厚', bevelSegments: '倒角分段', subdivide: '细分步长', bend: '弯曲', twist: '扭转', fieldStrength: '场强度', tx: 'X', ty: 'Y', tz: 'Z', rx: 'RX', ry: 'RY', rz: 'RZ', t: '进度' };
        mkField(labels[k] || k, i);
      } else if (typeof v === 'string' && v.startsWith('#')) {
        const c = document.createElement('input');
        c.type = 'color'; c.className = 'col-inp'; c.value = v;
        c.onchange = () => onParamChange(k, c.value);
        mkField('颜色', c);
      } else if (typeof v === 'string') {
        const i = document.createElement('input');
        i.type = 'text'; i.className = 'txt-inp'; i.value = v;
        i.onchange = () => onParamChange(k, i.value);
        mkField(k === 'text' ? '文字内容' : k === 'role' ? '用途' : k, i);
      }
    }
  }

  _onMove(e) {
    if (this.wireDrag) {
      this.wireDrag.curX = e.clientX;
      this.wireDrag.curY = e.clientY;
      this.render();
      return;
    }
    if (!this.dragState) return;
    if (this.dragState.kind === 'pan') {
      this.panX = this.dragState.origPX + (e.clientX - this.dragState.startX);
      this.panY = this.dragState.origPY + (e.clientY - this.dragState.startY);
      this.render();
    } else if (this.dragState.kind === 'moveNodes') {
      const dx = (e.clientX - this.dragState.startX) / this.zoom;
      const dy = (e.clientY - this.dragState.startY) / this.zoom;
      for (const it of this.dragState.items) {
        it.n.x = Math.round(it.ox + dx);
        it.n.y = Math.round(it.oy + dy);
      }
      this.render();
    }
  }

  _onUp(e) {
    if (this.wireDrag) {
      const el = document.elementFromPoint(e.clientX, e.clientY);
      if (el && el.getAttribute?.('data-port-dir') === 'in') {
        const toNode = el.getAttribute('data-node-id');
        const toPort = el.getAttribute('data-port-id');
        const toType = el.getAttribute('data-port-type');
        const comp = this.app.getActiveComp();
        if (comp && toNode !== this.wireDrag.fromNode) {
          if (toType === this.wireDrag.type) {
            this.app.history.pushBefore(this.app.project, '连接节点');
            // Remove existing edge on that exact input port (output ports allow unlimited fan-out!)
            comp.nodeGraph.edges = comp.nodeGraph.edges.filter((x) => !(x.toNode === toNode && x.toPort === toPort));
            comp.nodeGraph.edges.push({
              id: createId('edge'),
              fromNode: this.wireDrag.fromNode,
              fromPort: this.wireDrag.fromPort,
              toNode,
              toPort,
            });
            invalidateNodeCache();
            this.app.compositor.invalidateAllCaches();
            this.app.renderNow(false);
          } else {
            this.app.toast(`端口类型不匹配：无法将 ${PORT_TYPES[this.wireDrag.type]?.label} 连接到 ${PORT_TYPES[toType]?.label}`);
          }
        }
      }
      this.wireDrag = null;
      this.render();
      return;
    }
    if (this.dragState) {
      if (this.dragState.kind === 'moveNodes') {
        this.app.history.commitTransaction(this.app.project);
        this.app.refreshUndoButtons();
      }
      this.dragState = null;
    }
  }

  duplicateSelected() {
    const comp = this.app.getActiveComp();
    if (!comp || !this.selectedIds.size) return;
    this.app.history.pushBefore(this.app.project, '复制节点');
    const newIds = new Set();
    for (const n of comp.nodeGraph.nodes.slice()) {
      if (!this.selectedIds.has(n.id)) continue;
      const copy = structuredClone(n);
      copy.id = createId('node');
      copy.name = `${n.name} 副本`;
      copy.x += 36; copy.y += 36;
      comp.nodeGraph.nodes.push(copy);
      newIds.add(copy.id);
    }
    this.selectedIds = newIds;
    invalidateNodeCache();
    this.render();
  }

  deleteSelected() {
    const comp = this.app.getActiveComp();
    if (!comp || !this.selectedIds.size) return;
    this.app.history.pushBefore(this.app.project, '删除节点');
    const del = this.selectedIds;
    comp.nodeGraph.nodes = comp.nodeGraph.nodes.filter((n) => !del.has(n.id));
    comp.nodeGraph.edges = comp.nodeGraph.edges.filter((e) => !del.has(e.fromNode) && !del.has(e.toNode));
    this.selectedIds.clear();
    invalidateNodeCache();
    this.app.compositor.invalidateAllCaches();
    this.render();
    this.app.renderNow(false);
  }

  groupSelected() {
    const comp = this.app.getActiveComp();
    if (!comp || this.selectedIds.size === 0) {
      this.app.toast('请先按住 Shift 选择要封装的节点');
      return;
    }
    const name = prompt('请输入节点组名称：', '自定义几何组');
    if (!name) return;
    this.app.history.pushBefore(this.app.project, '封装节点组');
    const grpNode = encapsulateNodesAsGroup(comp, this.app.project, [...this.selectedIds], name.trim());
    if (grpNode) {
      this.selectedIds = new Set([grpNode.id]);
      this.app.refreshProjectPanel();
      this.render();
      this.app.compositor.invalidateAllCaches();
      this.app.renderNow(false);
      this.app.toast(`已封装节点组「${name.trim()}」`);
    }
  }
}
