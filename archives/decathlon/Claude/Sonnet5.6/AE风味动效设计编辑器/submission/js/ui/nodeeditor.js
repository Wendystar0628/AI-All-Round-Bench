// 节点编辑器：创建、连接、断开、分支、复制、封装成组；端口有类型，节点显示当前结果
import { store } from '../core/store.js';
import { h, clear, icon, menu, toast } from './dom.js';
import { NODE_TYPES, TYPE_COLORS, TYPE_NAMES, nodeInputs, nodeOutputs, nodeErrors, createNode, canConnect, evalNode } from '../geom/nodes.js';
import { uid } from '../core/project.js';
import { findNode } from '../core/eval.js';
import { describe } from './inspector.js';
import * as A from './actions.js';

const NODE_W = 176;
const SVGNS = 'http://www.w3.org/2000/svg';

export class NodeEditor {
  constructor(app) {
    this.app = app;
    this.pan = [30, 30];
    this.zoom = 1;
    this.path = []; // 进入的节点组
    this.sig = '';
    this.wire = null;
    this.clipboard = null;
    this.build();
  }
  build() {
    this.crumb = h('div', { class: 'ne-crumb' });
    this.bar = h('div', { class: 'ne-bar' },
      this.crumb,
      h('button', { class: 'btn sm', type: 'button', onclick: (e) => { const r = e.currentTarget.getBoundingClientRect(); this.addMenu(r.left, r.bottom + 2, this.centerPoint()); } }, '＋ 添加节点'),
      h('button', { class: 'btn sm', type: 'button', title: 'Ctrl+D', onclick: () => this.duplicate() }, '复制'),
      h('button', { class: 'btn sm', type: 'button', title: 'Ctrl+G', onclick: () => this.group() }, '封装成组'),
      h('button', { class: 'btn sm', type: 'button', title: 'Ctrl+Shift+G', onclick: () => this.ungroup() }, '解组'),
      h('button', { class: 'btn sm', type: 'button', title: 'Delete', onclick: () => this.remove() }, '删除'),
      h('button', { class: 'btn sm', type: 'button', onclick: () => this.frameAll() }, '全部可见'),
      h('span', { class: 'spacer' }),
      h('span', { class: 'ne-legend' }, Object.entries(TYPE_NAMES).map(([k, v]) => h('span', { class: 'legend' }, h('i', { style: `background:${TYPE_COLORS[k]}` }), v))),
    );
    this.svg = document.createElementNS(SVGNS, 'svg');
    this.svg.setAttribute('class', 'ne-wires');
    this.layer = h('div', { class: 'ne-layer' });
    this.layer.append(this.svg);
    this.boxEl = h('div', { class: 'ne-box' });
    this.canvas = h('div', { class: 'ne-canvas', tabindex: '0', 'aria-label': '节点画布' }, this.layer, this.boxEl);
    this.el = h('div', { class: 'nodeeditor' }, this.bar, this.canvas);
    this.canvas.addEventListener('pointerdown', (e) => this.onDown(e));
    this.canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      const nodeEl = e.target.closest('.node');
      if (nodeEl) {
        const id = nodeEl.dataset.id;
        if (!store.selectedNodes.includes(id)) this.selectNodes([id]);
        const n = this.graph().nodes[id];
        menu(e.clientX, e.clientY, [
          { label: '复制节点', key: 'Ctrl+D', action: () => this.duplicate() },
          { label: '封装成组', key: 'Ctrl+G', action: () => this.group() },
          n.type === 'group' && { label: '进入组', action: () => this.enter(id) },
          n.type === 'group' && { label: '解组', action: () => this.ungroup() },
          { label: '断开所有输入', action: () => this.edit('断开连接', (g) => { g.nodes[id].inputs = {}; }) },
          nodeOutputs(n).some((o) => o[1] === 'geo') && { label: '用此输出新建实体图层', action: () => A.addGeoFromNode(id) },
          '-',
          { label: '删除', key: 'Delete', action: () => this.remove() },
        ]);
        return;
      }
      this.addMenu(e.clientX, e.clientY, this.toGraph(e));
    });
    this.canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const r = this.canvas.getBoundingClientRect();
      const x = e.clientX - r.left, y = e.clientY - r.top;
      const nz = Math.max(0.35, Math.min(1.6, this.zoom * (e.deltaY > 0 ? 1 / 1.12 : 1.12)));
      this.pan = [x - ((x - this.pan[0]) / this.zoom) * nz, y - ((y - this.pan[1]) / this.zoom) * nz];
      this.zoom = nz;
      this.applyTransform();
    }, { passive: false });
    this.canvas.addEventListener('dblclick', (e) => {
      const head = e.target.closest('.node-head');
      if (head) { const id = head.closest('.node').dataset.id; if (this.graph().nodes[id]?.type === 'group') this.enter(id); return; }
      if (!e.target.closest('.node')) this.addMenu(e.clientX, e.clientY, this.toGraph(e));
    });
  }
  graph() {
    let g = store.comp.graph;
    const valid = [];
    for (const id of this.path) {
      const n = g.nodes[id];
      if (!n || !n.subgraph) break;
      g = n.subgraph;
      valid.push(id);
    }
    this.path = valid;
    return g;
  }
  edit(label, fn) {
    store.commit(label, () => fn(this.graph()));
    this.app.refresh();
  }
  toGraph(e) {
    const r = this.canvas.getBoundingClientRect();
    return [(e.clientX - r.left - this.pan[0]) / this.zoom, (e.clientY - r.top - this.pan[1]) / this.zoom];
  }
  centerPoint() { return [(this.canvas.clientWidth / 2 - this.pan[0]) / this.zoom - 80, (this.canvas.clientHeight / 2 - this.pan[1]) / this.zoom - 40]; }
  applyTransform() {
    this.layer.style.transform = `translate(${this.pan[0]}px, ${this.pan[1]}px) scale(${this.zoom})`;
    this.canvas.style.backgroundPosition = `${this.pan[0]}px ${this.pan[1]}px`;
    this.canvas.style.backgroundSize = `${20 * this.zoom}px ${20 * this.zoom}px`;
  }
  addMenu(x, y, at) {
    const cats = {};
    for (const [type, def] of Object.entries(NODE_TYPES)) if (type !== 'group') (cats[def.cat] = cats[def.cat] || []).push([type, def.name]);
    menu(x, y, [{ header: '添加节点' }, ...Object.entries(cats).map(([cat, list]) => ({ label: cat, sub: list.map(([type, name]) => ({ label: name, action: () => this.add(type, at) })) }))]);
  }
  add(type, at) {
    let node;
    this.edit('添加节点', (g) => {
      node = createNode(store.project, type, Math.round(at[0]), Math.round(at[1]));
      const same = Object.values(g.nodes).filter((n) => n.type === type).length;
      if (same) node.name = `${node.name} ${same + 1}`;
      // 来源类节点默认指向当前选中的图层
      const sel = store.primary;
      const pd = NODE_TYPES[type].params.layer;
      if (pd) {
        const match = sel && pd.types.includes(sel.type) ? sel : store.comp.layers.find((l) => pd.types.includes(l.type));
        if (match) node.params.layer = match.id;
      }
      g.nodes[node.id] = node;
    });
    this.selectNodes([node.id]);
    return node;
  }
  selectNodes(ids) {
    store.selectedNodes = ids;
    this.refresh(true);
    this.app.inspector.refresh();
  }
  remove() {
    const ids = store.selectedNodes.slice();
    if (!ids.length) return;
    const users = store.comp.layers.filter((l) => l.geo?.source.type === 'node' && ids.includes(l.geo.source.nodeId));
    this.edit('删除节点', (g) => {
      for (const id of ids) delete g.nodes[id];
      for (const n of Object.values(g.nodes)) for (const [k, l] of Object.entries(n.inputs || {})) if (l && ids.includes(l.node)) delete n.inputs[k];
    });
    store.selectedNodes = [];
    if (users.length) toast(`实体图层「${users.map((l) => l.name).join('、')}」失去了几何来源，可在属性面板重新选择或撤销`, 'warn');
    this.app.refresh();
  }
  duplicate() {
    const ids = store.selectedNodes.slice();
    if (!ids.length) return;
    const added = [];
    this.edit('复制节点', (g) => {
      const map = new Map();
      for (const id of ids) {
        const n = g.nodes[id];
        if (!n) continue;
        const c = JSON.parse(JSON.stringify(n));
        c.id = uid(store.project, 'n');
        c.name = `${n.name} 副本`;
        c.x += 30; c.y += 110;
        if (c.subgraph) renameSubgraph(c);
        map.set(id, c.id);
        g.nodes[c.id] = c;
        added.push(c);
      }
      for (const c of added) for (const l of Object.values(c.inputs || {})) if (l && map.has(l.node)) l.node = map.get(l.node);
    });
    this.selectNodes(added.map((n) => n.id));
  }
  group() {
    const ids = store.selectedNodes.filter((id) => this.graph().nodes[id]);
    if (ids.length < 1) { toast('请先框选要封装的节点', 'warn'); return; }
    let gnode;
    this.edit('封装节点组', (g) => {
      const set = new Set(ids);
      const members = ids.map((id) => g.nodes[id]);
      const x = Math.min(...members.map((n) => n.x)), y = Math.min(...members.map((n) => n.y));
      gnode = { id: uid(store.project, 'n'), type: 'group', name: '节点组', x, y, params: {}, inputs: {}, ins: [], outs: [], subgraph: { nodes: {} } };
      // 外部输入 → 组输入端口
      for (const n of members) {
        for (const [port, link] of Object.entries(n.inputs || {})) {
          if (!link || set.has(link.node)) continue;
          const def = nodeInputs(n).find((i) => i[0] === port);
          let entry = gnode.ins.find((i) => i.src === `${link.node}.${link.port}`);
          if (!entry) {
            entry = { name: `in${gnode.ins.length + 1}`, type: def[1], label: def[2], targets: [], src: `${link.node}.${link.port}` };
            gnode.ins.push(entry);
            gnode.inputs[entry.name] = { node: link.node, port: link.port };
          }
          entry.targets.push({ node: n.id, port });
          delete n.inputs[port];
        }
      }
      // 外部使用者 → 组输出端口
      for (const other of Object.values(g.nodes)) {
        if (set.has(other.id)) continue;
        for (const [port, link] of Object.entries(other.inputs || {})) {
          if (!link || !set.has(link.node)) continue;
          let entry = gnode.outs.find((o) => o.from.node === link.node && o.from.port === link.port);
          if (!entry) {
            const def = nodeOutputs(g.nodes[link.node]).find((o) => o[0] === link.port);
            entry = { name: `out${gnode.outs.length + 1}`, type: def[1], label: def[2], from: { node: link.node, port: link.port } };
            gnode.outs.push(entry);
          }
          other.inputs[port] = { node: gnode.id, port: entry.name };
        }
      }
      // 没有外部使用者时，暴露末端节点的输出
      if (!gnode.outs.length) {
        for (const n of members) {
          const used = members.some((m) => Object.values(m.inputs || {}).some((l) => l && l.node === n.id));
          if (used) continue;
          const def = nodeOutputs(n)[0];
          if (def) gnode.outs.push({ name: `out${gnode.outs.length + 1}`, type: def[1], label: def[2], from: { node: n.id, port: def[0] } });
        }
      }
      for (const n of members) { gnode.subgraph.nodes[n.id] = n; delete g.nodes[n.id]; }
      g.nodes[gnode.id] = gnode;
      // 实体图层引用组内节点时改指向组
      for (const l of store.comp.layers) if (l.geo?.source.type === 'node' && set.has(l.geo.source.nodeId)) l.geo.source.nodeId = gnode.id;
    });
    this.selectNodes([gnode.id]);
    toast('已封装成组，双击组标题进入内部');
  }
  ungroup() {
    const g0 = this.graph();
    const node = g0.nodes[store.selectedNodes[0]];
    if (!node || node.type !== 'group') { toast('请选择一个节点组', 'warn'); return; }
    const ids = Object.keys(node.subgraph.nodes);
    this.edit('解组', (g) => {
      const gn = g.nodes[node.id];
      for (const n of Object.values(gn.subgraph.nodes)) g.nodes[n.id] = n;
      for (const i of gn.ins) { const link = gn.inputs[i.name]; if (link) for (const t of i.targets) if (g.nodes[t.node]) g.nodes[t.node].inputs[t.port] = { ...link }; }
      for (const other of Object.values(g.nodes)) for (const [port, l] of Object.entries(other.inputs || {})) {
        if (l && l.node === node.id) { const o = gn.outs.find((q) => q.name === l.port); if (o) other.inputs[port] = { ...o.from }; else delete other.inputs[port]; }
      }
      const out = gn.outs.find((o) => o.type === 'geo');
      for (const l of store.comp.layers) if (l.geo?.source.type === 'node' && l.geo.source.nodeId === node.id && out) l.geo.source.nodeId = out.from.node;
      delete g.nodes[node.id];
    });
    this.selectNodes(ids);
  }
  enter(id) { this.path.push(id); store.selectedNodes = []; this.refresh(true); this.frameAll(); }
  frameAll() {
    const nodes = Object.values(this.graph().nodes);
    const W = this.canvas.clientWidth, H = this.canvas.clientHeight;
    if (!nodes.length || !W) { this.pan = [30, 30]; this.zoom = 1; this.applyTransform(); return; }
    const x0 = Math.min(...nodes.map((n) => n.x)), x1 = Math.max(...nodes.map((n) => n.x + NODE_W));
    const y0 = Math.min(...nodes.map((n) => n.y)), y1 = Math.max(...nodes.map((n) => n.y + 150));
    this.zoom = Math.max(0.35, Math.min(1.1, Math.min((W - 40) / (x1 - x0), (H - 30) / (y1 - y0))));
    this.pan = [(W - (x1 - x0) * this.zoom) / 2 - x0 * this.zoom, (H - (y1 - y0) * this.zoom) / 2 - y0 * this.zoom];
    this.applyTransform();
  }
  signature() {
    const g = this.graph();
    return `${store.compId}|${this.path.join()}|${store.selectedNodes.join()}|${JSON.stringify(Object.values(g.nodes).map((n) => [n.id, n.name, n.type, n.x, n.y, n.inputs, n.ins?.length, n.outs?.length]))}`;
  }
  refresh(force = false) {
    if (!this.el.isConnected || this.el.offsetParent === null) return;
    const sig = this.signature();
    if (force || sig !== this.sig) { if (!this.dragging) { this.sig = sig; this.buildNodes(); } }
    this.updateResults();
  }
  buildNodes() {
    const g = this.graph();
    clear(this.crumb);
    this.crumb.append(h('button', { class: `crumb${this.path.length ? '' : ' on'}`, type: 'button', onclick: () => { this.path = []; store.selectedNodes = []; this.refresh(true); this.frameAll(); } }, `${store.comp.name} 节点图`));
    let cur = store.comp.graph;
    this.path.forEach((id, i) => {
      const n = cur.nodes[id];
      cur = n.subgraph;
      this.crumb.append(h('span', null, '›'), h('button', { class: `crumb${i === this.path.length - 1 ? ' on' : ''}`, type: 'button', onclick: () => { this.path = this.path.slice(0, i + 1); this.refresh(true); } }, n.name));
    });
    for (const el of [...this.layer.querySelectorAll('.node,.ne-empty')]) el.remove();
    this.nodeEls = new Map();
    const bound = new Set();
    // 组内：被组输入绑定的端口
    if (this.path.length) {
      let p = store.comp.graph, gn = null;
      for (const id of this.path) { gn = p.nodes[id]; p = gn.subgraph; }
      for (const i of gn.ins) for (const t of i.targets) bound.add(`${t.node}.${t.port}`);
    }
    for (const n of Object.values(g.nodes)) {
      const sel = store.selectedNodes.includes(n.id);
      const ins = nodeInputs(n), outs = nodeOutputs(n);
      const port = (dir, [name, type, label]) => h('div', { class: `port ${dir}`, title: `${label}：${TYPE_NAMES[type]}类型${dir === 'in' ? '输入' : '输出'}` },
        h('span', { class: `dot${dir === 'in' && (n.inputs?.[name] || bound.has(`${n.id}.${name}`)) ? ' linked' : ''}`, style: `--c:${TYPE_COLORS[type]}`, 'data-node': n.id, 'data-port': name, 'data-dir': dir }),
        h('span', { class: 'plbl' }, label, bound.has(`${n.id}.${name}`) && dir === 'in' ? '（组输入）' : ''));
      const preview = h('canvas', { class: 'node-preview', width: 160, height: 80 });
      const info = h('div', { class: 'node-info' });
      const el = h('div', { class: `node${sel ? ' sel' : ''}${n.type === 'group' ? ' group' : ''}`, 'data-id': n.id, style: `left:${n.x}px;top:${n.y}px` },
        h('div', { class: 'node-head' }, h('span', { class: 'node-name' }, n.name), h('span', { class: 'node-type' }, NODE_TYPES[n.type].cat)),
        h('div', { class: 'node-ports' }, h('div', { class: 'ins' }, ins.map((i) => port('in', i))), h('div', { class: 'outs' }, outs.map((o) => port('out', o)))),
        preview, info);
      this.layer.append(el);
      this.nodeEls.set(n.id, { el, preview, info, node: n });
    }
    if (!Object.keys(g.nodes).length) this.layer.append(h('div', { class: 'ne-empty' }, '空节点图：右键或双击添加节点。例如 文字输入 → 偏移路径 → 挤出 → 几何输出'));
    this.applyTransform();
    this.drawWires();
  }
  portPos(nodeId, port, dir) {
    const dot = this.layer.querySelector(`.dot[data-node="${nodeId}"][data-port="${port}"][data-dir="${dir}"]`);
    if (!dot) return null;
    const a = dot.getBoundingClientRect(), b = this.layer.getBoundingClientRect();
    return [(a.left + a.width / 2 - b.left) / this.zoom, (a.top + a.height / 2 - b.top) / this.zoom];
  }
  drawWires() {
    const g = this.graph();
    while (this.svg.firstChild) this.svg.firstChild.remove();
    const add = (a, b, color, dashed, key) => {
      const p = document.createElementNS(SVGNS, 'path');
      const dx = Math.max(40, Math.abs(b[0] - a[0]) * 0.45);
      p.setAttribute('d', `M${a[0]} ${a[1]} C${a[0] + dx} ${a[1]} ${b[0] - dx} ${b[1]} ${b[0]} ${b[1]}`);
      p.setAttribute('stroke', color);
      if (dashed) p.setAttribute('stroke-dasharray', '6 4');
      if (key) p.dataset.key = key;
      this.svg.append(p);
    };
    for (const n of Object.values(g.nodes)) for (const [port, link] of Object.entries(n.inputs || {})) {
      if (!link || (this.wire && this.wire.detached === `${n.id}.${port}`)) continue;
      const a = this.portPos(link.node, link.port, 'out'), b = this.portPos(n.id, port, 'in');
      const src = g.nodes[link.node];
      if (!a || !b || !src) continue;
      const type = nodeOutputs(src).find((o) => o[0] === link.port)?.[1];
      add(a, b, TYPE_COLORS[type] || '#888', false, `${n.id}.${port}`);
    }
    if (this.wire) add(this.wire.a, this.wire.b, this.wire.color, true);
  }
  updateResults() {
    if (!this.nodeEls) return;
    const comp = store.comp;
    for (const { el, preview, info, node } of this.nodeEls.values()) {
      const n = findNode(comp.graph, node.id);
      if (!n) continue;
      const outs = nodeOutputs(n);
      const main = outs.find((o) => o[1] === 'geo') || outs[0];
      let v = null;
      if (main) v = evalNode(store.scene, comp, n.id, main[0], store.time);
      const err = nodeErrors.get(n.id);
      el.classList.toggle('error', !!err);
      info.textContent = err || (main ? describe(main[1], v) : '');
      drawPreview(preview, main ? main[1] : null, v);
    }
  }
  onDown(e) {
    this.canvas.focus({ preventScroll: true });
    if (e.button === 1 || (e.button === 0 && e.altKey)) { this.dragPan(e); return; }
    if (e.button !== 0) return;
    const dot = e.target.closest('.dot');
    if (dot) { this.dragWire(e, dot); return; }
    const nodeEl = e.target.closest('.node');
    if (nodeEl) {
      const id = nodeEl.dataset.id;
      if (e.shiftKey || e.ctrlKey) { this.selectNodes(store.selectedNodes.includes(id) ? store.selectedNodes.filter((x) => x !== id) : [...store.selectedNodes, id]); return; }
      if (!store.selectedNodes.includes(id)) this.selectNodes([id]);
      else this.app.inspector.refresh();
      this.dragNodes(e);
      return;
    }
    this.dragBox(e);
  }
  track(move, up) {
    const m = (ev) => move(ev);
    const u = (ev) => { removeEventListener('pointermove', m); removeEventListener('pointerup', u); up && up(ev); };
    addEventListener('pointermove', m);
    addEventListener('pointerup', u);
  }
  dragPan(e) {
    e.preventDefault();
    const p0 = [e.clientX, e.clientY], pan0 = this.pan.slice();
    this.track((ev) => { this.pan = [pan0[0] + ev.clientX - p0[0], pan0[1] + ev.clientY - p0[1]]; this.applyTransform(); });
  }
  dragNodes(e) {
    e.preventDefault();
    const g = this.graph();
    const p0 = [e.clientX, e.clientY];
    const orig = store.selectedNodes.map((id) => g.nodes[id] && { id, x: g.nodes[id].x, y: g.nodes[id].y }).filter(Boolean);
    let started = false;
    this.track((ev) => {
      const dx = (ev.clientX - p0[0]) / this.zoom, dy = (ev.clientY - p0[1]) / this.zoom;
      if (!started) { if (Math.hypot(dx, dy) < 3) return; started = true; store.begin('移动节点'); this.dragging = true; }
      const gr = this.graph();
      for (const o of orig) {
        const n = gr.nodes[o.id];
        n.x = Math.round(o.x + dx); n.y = Math.round(o.y + dy);
        const el = this.nodeEls.get(o.id)?.el;
        if (el) { el.style.left = `${n.x}px`; el.style.top = `${n.y}px`; }
      }
      this.drawWires();
    }, () => { this.dragging = false; if (started) { store.touch('layout'); store.end(); this.app.refresh(); } });
  }
  dragBox(e) {
    const r = this.canvas.getBoundingClientRect();
    const p0 = [e.clientX, e.clientY];
    let moved = false;
    this.track((ev) => {
      moved = moved || Math.hypot(ev.clientX - p0[0], ev.clientY - p0[1]) > 3;
      if (!moved) return;
      Object.assign(this.boxEl.style, { display: 'block', left: `${Math.min(p0[0], ev.clientX) - r.left}px`, top: `${Math.min(p0[1], ev.clientY) - r.top}px`, width: `${Math.abs(ev.clientX - p0[0])}px`, height: `${Math.abs(ev.clientY - p0[1])}px` });
    }, (ev) => {
      this.boxEl.style.display = 'none';
      if (!moved) { this.selectNodes([]); return; }
      const x0 = Math.min(p0[0], ev.clientX), x1 = Math.max(p0[0], ev.clientX), y0 = Math.min(p0[1], ev.clientY), y1 = Math.max(p0[1], ev.clientY);
      const ids = [...this.nodeEls.entries()].filter(([, v]) => { const b = v.el.getBoundingClientRect(); return b.right > x0 && b.left < x1 && b.bottom > y0 && b.top < y1; }).map(([id]) => id);
      this.selectNodes(ids);
    });
  }
  dragWire(e, dot) {
    e.preventDefault();
    e.stopPropagation();
    const g = this.graph();
    let fromNode = dot.dataset.node, fromPort = dot.dataset.port, dir = dot.dataset.dir, detached = null;
    // 从已连接的输入端口拖出 = 摘下这条线
    if (dir === 'in') {
      const link = g.nodes[fromNode].inputs?.[fromPort];
      if (link) { detached = `${fromNode}.${fromPort}`; fromNode = link.node; fromPort = link.port; dir = 'out'; }
    }
    const a = this.portPos(fromNode, fromPort, dir);
    const list = dir === 'out' ? nodeOutputs(g.nodes[fromNode]) : nodeInputs(g.nodes[fromNode]);
    const type = list.find((o) => o[0] === fromPort)?.[1];
    this.wire = { a: dir === 'out' ? a : a.slice(), b: a.slice(), color: TYPE_COLORS[type] || '#888', detached };
    const graphPoint = (ev) => { const b = this.layer.getBoundingClientRect(); return [(ev.clientX - b.left) / this.zoom, (ev.clientY - b.top) / this.zoom]; };
    this.track((ev) => {
      if (dir === 'out') this.wire.b = graphPoint(ev); else this.wire.a = graphPoint(ev);
      this.drawWires();
    }, (ev) => {
      this.wire = null;
      const target = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.dot,.port');
      const td = target && (target.classList.contains('dot') ? target : target.querySelector('.dot'));
      let msg = null;
      if (td && td.dataset.dir !== dir) {
        const [from, fp, to, tp] = dir === 'out' ? [fromNode, fromPort, td.dataset.node, td.dataset.port] : [td.dataset.node, td.dataset.port, fromNode, fromPort];
        msg = canConnect(g, from, fp, to, tp);
        if (!msg) this.edit('连接节点', (gr) => {
          if (detached) { const [n, p] = detached.split('.'); delete gr.nodes[n].inputs[p]; }
          gr.nodes[to].inputs = gr.nodes[to].inputs || {};
          gr.nodes[to].inputs[tp] = { node: from, port: fp };
        });
      } else if (detached) {
        this.edit('断开连接', (gr) => { const [n, p] = detached.split('.'); delete gr.nodes[n].inputs[p]; });
      } else if (!td && !ev.target.closest('.node')) {
        // 拖到空白处：添加节点菜单
        this.addMenu(ev.clientX, ev.clientY, graphPoint(ev));
      }
      if (msg) toast(msg, 'warn');
      this.refresh(true);
    });
  }
}

function renameSubgraph(group) {
  const map = new Map();
  const nodes = {};
  for (const n of Object.values(group.subgraph.nodes)) { const id = uid(store.project, 'n'); map.set(n.id, id); n.id = id; nodes[id] = n; }
  for (const n of Object.values(nodes)) for (const l of Object.values(n.inputs || {})) if (l && map.has(l.node)) l.node = map.get(l.node);
  for (const i of group.ins) for (const t of i.targets) t.node = map.get(t.node) || t.node;
  for (const o of group.outs) o.from.node = map.get(o.from.node) || o.from.node;
  group.subgraph.nodes = nodes;
}

function drawPreview(canvas, type, v) {
  const c = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  c.clearRect(0, 0, W, H);
  if (v === null || v === undefined) return;
  if (type === 'number' || type === 'string') {
    c.fillStyle = '#e8e4dd'; c.textAlign = 'center';
    const s = type === 'number' ? String(Math.round(v * 100) / 100) : String(v).slice(0, 8);
    c.font = `${type === 'number' ? 26 : 34}px "Noto Sans SC UI", sans-serif`;
    c.fillText(s, W / 2, H / 2 + 11);
    return;
  }
  if (type === 'color') { c.fillStyle = `rgb(${v.map((x) => Math.round(x * 255)).join(',')})`; c.fillRect(30, 14, W - 60, H - 28); return; }
  if (type === 'vector') { c.fillStyle = '#e8e4dd'; c.textAlign = 'center'; c.font = '14px sans-serif'; c.fillText(v.map((x) => Math.round(x)).join(' , '), W / 2, H / 2 + 5); return; }
  if (type === 'field') {
    // 场强截面
    const n = 20;
    for (let i = 0; i < n; i++) for (let j = 0; j < n / 2; j++) {
      const d = Math.hypot(i - n / 2 + 0.5, j - n / 4 + 0.5) / (n / 4);
      const w = v.type === 'noise' ? 0.5 + 0.5 * Math.sin(i * 1.7) * Math.cos(j * 2.3) : Math.max(0, 1 - d);
      c.fillStyle = `rgba(214,120,184,${w})`;
      c.fillRect((i * W) / n, (j * H) / (n / 2), W / n - 1, H / (n / 2) - 1);
    }
    return;
  }
  let pts = [];
  const lines = [];
  if (v.type === 'path') for (const ct of v.contours) lines.push({ pts: ct.pts, closed: ct.closed });
  else if (v.type === 'points') pts = v.pts.map((q) => q.p);
  else {
    const p = v.mesh.pos, idx = v.mesh.idx;
    const step = Math.max(1, Math.floor(idx.length / 3 / 500));
    for (let k = 0; k < idx.length; k += 3 * step) lines.push({ pts: [0, 1, 2].map((m) => { const i = idx[k + m] * 3; return [p[i] + p[i + 2] * 0.35, p[i + 1] - p[i + 2] * 0.25]; }), closed: true });
  }
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const l of lines) for (const p of l.pts) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
  for (const p of pts) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
  if (x0 > x1) return;
  const s = Math.min((W - 10) / Math.max(1, x1 - x0), (H - 10) / Math.max(1, y1 - y0));
  const map = (p) => [W / 2 + (p[0] - (x0 + x1) / 2) * s, H / 2 + (p[1] - (y0 + y1) / 2) * s];
  c.strokeStyle = '#48c6ae'; c.lineWidth = v.type === 'path' ? 1.3 : 0.5;
  c.beginPath();
  for (const l of lines) {
    l.pts.forEach((p, i) => { const q = map(p); if (i) c.lineTo(q[0], q[1]); else c.moveTo(q[0], q[1]); });
    if (l.closed) c.closePath();
  }
  c.stroke();
  c.fillStyle = '#48c6ae';
  for (const p of pts) { const q = map(p); c.fillRect(q[0] - 1.5, q[1] - 1.5, 3, 3); }
}
export { icon };
