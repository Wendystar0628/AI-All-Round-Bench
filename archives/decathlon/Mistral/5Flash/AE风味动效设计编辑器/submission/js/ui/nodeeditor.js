// 节点编辑器：可视化程序节点图（创建/连接/断开/分支/复制/封装组）
import { el, clear, showDialog } from './dom.js';
import { NODE_TYPES, PORT_TYPES, createNode, createConnection, encapsulateNodes, evalNodeGraph } from '../nodes/graph.js';
import { createLayer } from '../core/model.js';
import { clamp, uid, deepClone } from '../core/util.js';

const NODE_W = 150;
const NODE_H = 34;
const PORT_R = 6;

export class NodeEditor {
  constructor(app) {
    this.app = app;
    this.store = app.store;
    this.panel = document.getElementById('node-panel');
    this.graphStack = []; // 组导航栈 [{layerId, nodeId}]
    this.selected = new Set();
    this.connecting = null;
    this.build();
  }

  get comp() { return this.store.activeComp; }

  currentLayer() {
    const comp = this.comp;
    if (!comp) return null;
    const sel = this.app.selectedLayer();
    if (sel && sel.type === 'node') return sel;
    return comp.layers.find(l => l.type === 'node') || null;
  }

  currentGraph() {
    const layer = this.currentLayer();
    if (!layer) return null;
    let graph = layer.nodeGraph;
    for (const g of this.graphStack) {
      const node = graph.nodes.find(n => n.id === g.nodeId);
      if (!node || !node.subGraph) return graph;
      graph = node.subGraph;
    }
    return graph;
  }

  build() {
    clear(this.panel);
    this.canvas = el('canvas', { id: 'node-canvas' });
    this.panel.appendChild(this.canvas);
    this.toolbar = el('div', { class: 'node-toolbar' });
    this.panel.appendChild(this.toolbar);
    this.hint = el('div', { class: 'node-hint' }, '拖拽端口连线 · 双击空白添加节点 · 右键节点更多操作 · Delete 删除');
    this.panel.appendChild(this.hint);
    this.ctx = this.canvas.getContext('2d');
    this.buildToolbar();
    this.bindEvents();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.panel);
    this.resize();
  }

  buildToolbar() {
    clear(this.toolbar);
    // 面包屑
    const crumb = el('div', { class: 'node-breadcrumb' });
    const layer = this.currentLayer();
    crumb.appendChild(el('span', { onclick: () => { this.graphStack = []; this.refresh(); } }, layer ? layer.name : '（无节点图层）'));
    for (const g of this.graphStack) {
      crumb.appendChild(el('span', {}, ' / '));
      const graph = this.currentGraph();
      crumb.appendChild(el('span', { onclick: () => { this.graphStack = this.graphStack.slice(0, this.graphStack.indexOf(g)); this.refresh(); } }, g.title || '组'));
    }
    this.toolbar.appendChild(crumb);
    // 添加节点
    const addSel = el('select', { style: { marginLeft: '8px' } },
      el('option', { value: '' }, '＋ 添加节点…'),
      ...Object.entries(NODE_TYPES).filter(([k]) => k !== 'group-in' && k !== 'group-out').map(([k, def]) =>
        el('option', { value: k }, def.title)));
    addSel.addEventListener('change', () => {
      if (!addSel.value) return;
      this.addNode(addSel.value);
      addSel.value = '';
    });
    this.toolbar.appendChild(addSel);
    this.toolbar.appendChild(el('button', { onclick: () => this.encapsulate() }, '封装为组'));
    this.toolbar.appendChild(el('button', { onclick: () => this.deleteSelected() }, '删除'));
    this.toolbar.appendChild(el('button', { onclick: () => this.duplicateSelected() }, '复制'));
  }

  addNode(type, x, y) {
    const layer = this.currentLayer();
    if (!layer) {
      // 自动创建节点图层
      const comp = this.comp;
      if (!comp) return;
      this.store.mutate('新建节点图层', () => {
        const l = createLayer('node', '节点图层', comp);
        l.inPoint = 0; l.outPoint = comp.duration;
        comp.layers.unshift(l);
        this.store.setSelection({ layers: [l.id], keys: [], props: [] });
      });
      this.app.invalidateCaches();
      this.app.refreshAll();
    }
    const graph = this.currentGraph();
    if (!graph) return;
    this.store.mutate('添加节点', () => {
      const n = createNode(type, x ?? (60 + Math.random() * 200), y ?? (60 + Math.random() * 160));
      graph.nodes.push(n);
      this.selected = new Set([n.id]);
    });
    this.app.invalidateCaches();
    this.app.refreshAll();
  }

  encapsulate() {
    const graph = this.currentGraph();
    if (!graph || this.selected.size === 0) { this.app.setStatus('请先框选或点击选择要封装的节点'); return; }
    this.store.mutate('封装节点组', () => {
      const groupNode = encapsulateNodes(graph, [...this.selected]);
      if (groupNode) {
        groupNode.x = 100; groupNode.y = 100;
        this.selected = new Set([groupNode.id]);
      }
    });
    this.app.invalidateCaches();
    this.app.refreshAll();
    this.app.setStatus('已封装为节点组，双击组节点进入内部编辑');
  }

  deleteSelected() {
    const graph = this.currentGraph();
    if (!graph || !this.selected.size) return;
    this.store.mutate('删除节点', () => {
      graph.nodes = graph.nodes.filter(n => !this.selected.has(n.id));
      graph.connections = graph.connections.filter(c => !this.selected.has(c.from.node) && !this.selected.has(c.to.node));
      this.selected.clear();
    });
    this.app.invalidateCaches();
    this.app.refreshAll();
  }

  duplicateSelected() {
    const graph = this.currentGraph();
    if (!graph || !this.selected.size) return;
    this.store.mutate('复制节点', () => {
      const idMap = new Map();
      const newIds = [];
      for (const n of graph.nodes) {
        if (!this.selected.has(n.id)) continue;
        const copy = deepClone(n);
        copy.id = uid('node');
        copy.x += 30; copy.y += 30;
        idMap.set(n.id, copy.id);
        graph.nodes.push(copy);
        newIds.push(copy.id);
      }
      for (const c of graph.connections) {
        if (idMap.has(c.from.node) && idMap.has(c.to.node)) {
          graph.connections.push({ id: uid('conn'), from: { node: idMap.get(c.from.node), port: c.from.port }, to: { node: idMap.get(c.to.node), port: c.to.port } });
        }
      }
      this.selected = new Set(newIds);
    });
    this.app.invalidateCaches();
    this.app.refreshAll();
  }

  resize() {
    const w = this.panel.clientWidth, h = this.panel.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = w * dpr; this.canvas.height = h * dpr;
    this.canvas.style.width = w + 'px'; this.canvas.style.height = h + 'px';
    this.dpr = dpr; this.cssW = w; this.cssH = h;
    this.draw();
  }

  bindEvents() {
    const c = this.canvas;
    c.addEventListener('mousedown', (e) => this.onMouseDown(e));
    window.addEventListener('mousemove', (e) => this.onMouseMove(e));
    window.addEventListener('mouseup', (e) => this.onMouseUp(e));
    c.addEventListener('dblclick', (e) => this.onDblClick(e));
    c.addEventListener('contextmenu', (e) => this.onContextMenu(e));
    c.addEventListener('wheel', (e) => { e.preventDefault(); }, { passive: false });
    window.addEventListener('keydown', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT')) return;
      if ((e.key === 'Delete' || e.key === 'Backspace') && this.app.bottomTab === 'node' && this.selected.size) {
        e.preventDefault();
        this.deleteSelected();
      }
    });
  }

  localPos(e) {
    const rect = this.canvas.getBoundingClientRect();
    return [e.clientX - rect.left, e.clientY - rect.top];
  }

  nodeAt(x, y) {
    const graph = this.currentGraph();
    if (!graph) return null;
    for (let i = graph.nodes.length - 1; i >= 0; i--) {
      const n = graph.nodes[i];
      const h = this.nodeHeight(n);
      if (x >= n.x && x <= n.x + NODE_W && y >= n.y && y <= n.y + h) return n;
    }
    return null;
  }

  nodeHeight(n) {
    const def = NODE_TYPES[n.type];
    if (!def) return NODE_H;
    const ports = Math.max((def.inputs || []).length, (def.outputs || []).length);
    return NODE_H + Math.max(0, ports - 1) * 18 + 8;
  }

  portPos(n, portId, isInput) {
    const def = NODE_TYPES[n.type];
    if (!def) return [n.x, n.y];
    const ports = isInput ? (def.inputs || []) : (def.outputs || []);
    const idx = ports.findIndex(p => p.id === portId);
    const x = isInput ? n.x : n.x + NODE_W;
    const y = n.y + NODE_H + 6 + Math.max(0, idx) * 18;
    return [x, y];
  }

  hitPort(x, y) {
    const graph = this.currentGraph();
    if (!graph) return null;
    for (const n of graph.nodes) {
      const def = NODE_TYPES[n.type];
      if (!def) continue;
      for (const p of def.inputs || []) {
        const [px, py] = this.portPos(n, p.id, true);
        if (Math.hypot(x - px, y - py) < PORT_R + 4) return { node: n, port: p, isInput: true };
      }
      for (const p of def.outputs || []) {
        const [px, py] = this.portPos(n, p.id, false);
        if (Math.hypot(x - px, y - py) < PORT_R + 4) return { node: n, port: p, isInput: false };
      }
      // 组节点的接口端口
      if (n.type === 'group' && n.interface) {
        (n.interface.inputs || []).forEach((p, i) => {
          const px = n.x, py = n.y + NODE_H + 6 + i * 18;
          if (Math.hypot(x - px, y - py) < PORT_R + 4) return { node: n, port: { id: p.id, type: p.type }, isInput: true };
        });
        (n.interface.outputs || []).forEach((p, i) => {
          const px = n.x + NODE_W, py = n.y + NODE_H + 6 + i * 18;
          if (Math.hypot(x - px, y - py) < PORT_R + 4) return { node: n, port: { id: p.id, type: p.type }, isInput: false };
        });
      }
    }
    return null;
  }

  onMouseDown(e) {
    if (e.button !== 0) return;
    const [x, y] = this.localPos(e);
    const port = this.hitPort(x, y);
    if (port) {
      if (port.isInput) {
        // 从输入端口拖起：断开已有连线并重新连接
        const graph = this.currentGraph();
        const existing = graph.connections.find(c => c.to.node === port.node.id && c.to.port === port.port.id);
        if (existing) {
          this.store.mutate('断开连线', () => {
            graph.connections = graph.connections.filter(c => c.id !== existing.id);
          });
          const srcNode = graph.nodes.find(n => n.id === existing.from.node);
          if (srcNode) {
            this.connecting = { fromNode: srcNode, fromPort: existing.from.port, x, y };
            this.app.invalidateCaches();
            this.draw();
            return;
          }
        }
      } else {
        this.connecting = { fromNode: port.node, fromPort: port.port.id, x, y };
        this.draw();
        return;
      }
    }
    const node = this.nodeAt(x, y);
    if (node) {
      if (e.shiftKey) {
        if (this.selected.has(node.id)) this.selected.delete(node.id); else this.selected.add(node.id);
      } else if (!this.selected.has(node.id)) {
        this.selected = new Set([node.id]);
      }
      this.drag = { type: 'node', node, startX: x, startY: y, origX: node.x, origY: node.y, moved: false };
      this.store.beginAction('移动节点');
      this.draw();
      return;
    }
    // 空白：框选
    if (!e.shiftKey) this.selected.clear();
    this.drag = { type: 'marquee', startX: x, startY: y, curX: x, curY: y };
    this.draw();
  }

  onMouseMove(e) {
    const [x, y] = this.localPos(e);
    if (this.connecting) {
      this.connecting.x = x; this.connecting.y = y;
      this.draw();
      return;
    }
    const d = this.drag;
    if (!d) return;
    if (d.type === 'node') {
      const dx = x - d.startX, dy = y - d.startY;
      if (Math.abs(dx) + Math.abs(dy) > 2) d.moved = true;
      if (d.moved) {
        for (const n of this.currentGraph().nodes) {
          if (this.selected.has(n.id)) {
            if (n === d.node) { n.x = d.origX + dx; n.y = d.origY + dy; }
            else { n.x += dx - (d.lastDx || 0); n.y += dy - (d.lastDy || 0); }
          }
        }
        d.lastDx = dx; d.lastDy = dy;
        this.store.touch();
        this.draw();
      }
      return;
    }
    if (d.type === 'marquee') {
      d.curX = x; d.curY = y;
      this.draw();
    }
  }

  onMouseUp(e) {
    const [x, y] = this.localPos(e);
    if (this.connecting) {
      const target = this.hitPort(x, y);
      if (target && target.isInput) {
        const graph = this.currentGraph();
        const from = this.connecting.fromNode;
        // 类型检查
        const fromDef = NODE_TYPES[from.type];
        const outPort = (fromDef.outputs || []).find(p => p.id === this.connecting.fromPort)
          || (from.interface && from.interface.outputs || []).find(p => p.id === this.connecting.fromPort);
        const outType = outPort ? outPort.type : 'geometry';
        if (outType !== target.port.type && !(outType === 'scalar' && target.port.type === 'vector')) {
          this.app.setStatus(`类型不匹配：${PORT_TYPES[outType]?.label || outType} 不能连接到 ${PORT_TYPES[target.port.type]?.label || target.port.type}`);
        } else {
          this.store.mutate('连接节点', () => {
            graph.connections = graph.connections.filter(c => !(c.to.node === target.node.id && c.to.port === target.port.id));
            graph.connections.push(createConnection(from.id, this.connecting.fromPort, target.node.id, target.port.id));
          });
          this.app.invalidateCaches();
          this.app.refreshAll();
          this.app.setStatus('已连接');
        }
      }
      this.connecting = null;
      this.draw();
      return;
    }
    const d = this.drag;
    this.drag = null;
    if (!d) return;
    if (d.type === 'node' && d.moved) {
      this.store.endAction();
      this.app.refreshAll();
      return;
    }
    if (d.type === 'marquee') {
      const x0 = Math.min(d.startX, d.curX), x1 = Math.max(d.startX, d.curX);
      const y0 = Math.min(d.startY, d.curY), y1 = Math.max(d.startY, d.curY);
      if (x1 - x0 > 5 || y1 - y0 > 5) {
        const graph = this.currentGraph();
        if (graph) {
          for (const n of graph.nodes) {
            const h = this.nodeHeight(n);
            if (n.x < x1 && n.x + NODE_W > x0 && n.y < y1 && n.y + h > y0) this.selected.add(n.id);
          }
        }
      }
      this.draw();
    }
  }

  onDblClick(e) {
    const [x, y] = this.localPos(e);
    const node = this.nodeAt(x, y);
    if (node && node.type === 'group' && node.subGraph) {
      this.graphStack.push({ nodeId: node.id, title: node.title });
      this.selected.clear();
      this.refresh();
      return;
    }
    if (!node) {
      // 双击空白：快速添加常用节点
      this.addNode('transform', x - NODE_W / 2, y - NODE_H / 2);
    }
  }

  onContextMenu(e) {
    e.preventDefault();
    const [x, y] = this.localPos(e);
    const node = this.nodeAt(x, y);
    const menu = document.getElementById('menu-dropdown');
    clear(menu);
    menu.style.left = e.clientX + 'px';
    menu.style.top = e.clientY + 'px';
    const add = (label, fn) => {
      const row = el('div', { class: 'menu-row' }, label);
      row.addEventListener('click', () => { this.app.closeMenu(); fn(); });
      menu.appendChild(row);
    };
    if (node) {
      if (!this.selected.has(node.id)) this.selected = new Set([node.id]);
      add('复制节点', () => this.duplicateSelected());
      add('删除节点', () => this.deleteSelected());
      if (node.type === 'group' && node.subGraph) add('进入组内部', () => { this.graphStack.push({ nodeId: node.id, title: node.title }); this.refresh(); });
      add('封装选中为组', () => this.encapsulate());
      menu.appendChild(el('div', { class: 'menu-sep' }));
      add('查看当前输出', () => this.showNodeOutput(node));
    } else {
      for (const [k, def] of Object.entries(NODE_TYPES)) {
        if (k === 'group-in' || k === 'group-out') continue;
        add('添加：' + def.title, () => this.addNode(k, x, y));
      }
    }
    menu.classList.add('open');
  }

  showNodeOutput(node) {
    const layer = this.currentLayer();
    if (!layer) return;
    try {
      const geo = evalNodeGraph(this.store.evalCtx, this.comp, layer, this.store.time);
      const info = `轮廓 ${geo.contours.length} 个，点 ${geo.points.length} 个，网格 ${geo.mesh ? geo.mesh.indices.length / 3 + ' 三角面' : '无'}`;
      showDialog({ title: '节点输出：' + node.title, body: `<div style="line-height:2">${info}<br><span style="color:#9aa0ae">输出可同时供显示、变形、发射与碰撞使用</span></div>`, buttons: [{ label: '关闭', primary: true }] });
    } catch (e) {
      showDialog({ title: '求值错误', body: String(e.message || e), buttons: [{ label: '关闭', primary: true }] });
    }
  }

  refresh() {
    this.buildToolbar();
    this.draw();
  }

  draw() {
    const ctx = this.ctx;
    if (!ctx || !this.cssW) return;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.cssW, this.cssH);
    ctx.fillStyle = '#17181c';
    ctx.fillRect(0, 0, this.cssW, this.cssH);
    // 点阵背景
    ctx.fillStyle = 'rgba(120,130,150,0.15)';
    for (let x = 20; x < this.cssW; x += 24) for (let y = 20; y < this.cssH; y += 24) {
      ctx.fillRect(x, y, 1.5, 1.5);
    }
    const graph = this.currentGraph();
    if (!graph) {
      ctx.fillStyle = '#6b7280';
      ctx.font = '13px sans-serif';
      ctx.fillText('选择一个节点图层，或从上方菜单添加节点（将自动创建节点图层）', 30, 60);
      return;
    }
    // 连线
    for (const c of graph.connections) {
      const fromNode = graph.nodes.find(n => n.id === c.from.node);
      const toNode = graph.nodes.find(n => n.id === c.to.node);
      if (!fromNode || !toNode) continue;
      const [x1, y1] = this.portPos(fromNode, c.from.port, false);
      const [x2, y2] = this.portPos(toNode, c.to.port, true);
      const def = NODE_TYPES[fromNode.type];
      const outPort = (def?.outputs || []).find(p => p.id === c.from.port);
      const color = PORT_TYPES[outPort?.type]?.color || '#7fd4ff';
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      const mx = (x1 + x2) / 2;
      ctx.bezierCurveTo(mx, y1, mx, y2, x2, y2);
      ctx.stroke();
    }
    // 连接中的线
    if (this.connecting) {
      const [x1, y1] = this.portPos(this.connecting.fromNode, this.connecting.fromPort, false);
      ctx.strokeStyle = '#ffd479';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.bezierCurveTo((x1 + this.connecting.x) / 2, y1, (x1 + this.connecting.x) / 2, this.connecting.y, this.connecting.x, this.connecting.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    // 节点
    for (const n of graph.nodes) {
      const def = NODE_TYPES[n.type] || { title: n.title, inputs: [], outputs: [] };
      const h = this.nodeHeight(n);
      const selected = this.selected.has(n.id);
      // 主体
      ctx.fillStyle = selected ? '#3a3320' : '#262932';
      ctx.strokeStyle = selected ? '#e8a33d' : '#3a3f4d';
      ctx.lineWidth = selected ? 2 : 1;
      this.roundRect(ctx, n.x, n.y, NODE_W, h, 6);
      ctx.fill(); ctx.stroke();
      // 标题栏
      ctx.fillStyle = n.type === 'output' ? '#4a3a1a' : (n.type === 'group' ? '#2a3a2a' : '#2f333e');
      this.roundRect(ctx, n.x, n.y, NODE_W, NODE_H - 8, 6);
      ctx.fill();
      ctx.fillStyle = '#d8dbe2';
      ctx.font = '12px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(def.title || n.title, n.x + 8, n.y + 15);
      // 端口
      const drawPort = (p, isInput, idx) => {
        const [px, py] = this.portPos(n, p.id, isInput);
        ctx.fillStyle = PORT_TYPES[p.type]?.color || '#888';
        ctx.beginPath(); ctx.arc(px, py, PORT_R - 1, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#9aa0ae';
        ctx.font = '10px sans-serif';
        ctx.textAlign = isInput ? 'left' : 'right';
        ctx.fillText(p.label || p.id, isInput ? px + 10 : px - 10, py + 3);
      };
      (def.inputs || []).forEach((p, i) => drawPort(p, true, i));
      (def.outputs || []).forEach((p, i) => drawPort(p, false, i));
      if (n.type === 'group' && n.interface) {
        (n.interface.inputs || []).forEach((p, i) => {
          const px = n.x, py = n.y + NODE_H + 6 + i * 18;
          ctx.fillStyle = PORT_TYPES[p.type]?.color || '#888';
          ctx.beginPath(); ctx.arc(px, py, PORT_R - 1, 0, Math.PI * 2); ctx.fill();
        });
        (n.interface.outputs || []).forEach((p, i) => {
          const px = n.x + NODE_W, py = n.y + NODE_H + 6 + i * 18;
          ctx.fillStyle = PORT_TYPES[p.type]?.color || '#888';
          ctx.beginPath(); ctx.arc(px, py, PORT_R - 1, 0, Math.PI * 2); ctx.fill();
        });
      }
    }
    // 框选
    if (this.drag && this.drag.type === 'marquee') {
      const d = this.drag;
      ctx.strokeStyle = '#6fb3e0';
      ctx.fillStyle = 'rgba(111,179,224,0.08)';
      const x = Math.min(d.startX, d.curX), y = Math.min(d.startY, d.curY);
      ctx.fillRect(x, y, Math.abs(d.curX - d.startX), Math.abs(d.curY - d.startY));
      ctx.strokeRect(x, y, Math.abs(d.curX - d.startX), Math.abs(d.curY - d.startY));
    }
    ctx.textAlign = 'left';
  }

  roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
}
