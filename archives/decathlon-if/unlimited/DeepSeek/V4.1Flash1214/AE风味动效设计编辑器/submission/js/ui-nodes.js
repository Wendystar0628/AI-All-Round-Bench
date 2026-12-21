// 节点视图：几何节点图、端口类型、连线、分组与实时结果
import {
  NODE_DEFS, NODE_GROUPS, PORT_COLORS, newNode, newEdge, canConnect, evaluateNode, nodeResultSummary,
  nodeParam,
} from './nodes.js';
import { createEvalContext, findLayer } from './anim.js';
import { uid } from './util.js';
import { esc, icon } from './dom.js';
import { clamp } from './math.js';

const NODE_W = 168;
const HEAD_H = 31;
const PORT_TOP = 35;
const ROW_H = 22;

function rowsOf(node) {
  const def = NODE_DEFS[node.type] || { inputs: [], outputs: [] };
  return (def.inputs?.length || 0) + (def.outputs?.length || 0);
}
function nodeHeight(node) {
  return HEAD_H + 6 + rowsOf(node) * ROW_H + 24;
}
function portPos(node, portId, isOut) {
  const def = NODE_DEFS[node.type];
  if (!def) return { x: node.x, y: node.y + 48 };
  if (isOut) {
    const idx = def.outputs.findIndex((p) => p.id === portId);
    const row = (def.inputs?.length || 0) + Math.max(0, idx);
    return { x: node.x + NODE_W, y: node.y + PORT_TOP + row * ROW_H + ROW_H / 2 };
  }
  const idx = def.inputs.findIndex((p) => p.id === portId);
  return { x: node.x, y: node.y + PORT_TOP + Math.max(0, idx) * ROW_H + ROW_H / 2 };
}
function edgePath(p1, p2) {
  const dx = Math.max(32, Math.abs(p2.x - p1.x) * 0.48);
  return `M ${p1.x} ${p1.y} C ${p1.x + dx} ${p1.y}, ${p2.x - dx} ${p2.y}, ${p2.x} ${p2.y}`;
}
function isTypeCompatible(comp, fromNodeId, fromPort, toNodeId, toPort) {
  return canConnect(comp, fromNodeId, fromPort, toNodeId, toPort);
}
function wouldCycle(comp, fromNodeId, toNodeId) {
  // adding edge fromNode -> toNode; cycle if toNode can reach fromNode
  const edges = comp.nodes.edges || [];
  const seen = new Set();
  const stack = [toNodeId];
  while (stack.length) {
    const cur = stack.pop();
    if (cur === fromNodeId) return true;
    if (seen.has(cur)) continue;
    seen.add(cur);
    for (const e of edges) if (e.fromNode === cur) stack.push(e.toNode);
  }
  return false;
}
function findEdgeAtPort(comp, toNode, toPort) {
  return (comp.nodes.edges || []).find((e) => e.toNode === toNode && e.toPort === toPort);
}

function edgeColor(comp, e) {
  const node = comp.nodes.nodes.find((n) => n.id === e.fromNode);
  if (!node) return '#ff9a52';
  const def = NODE_DEFS[node.type];
  const p = def?.outputs.find((o) => o.id === e.fromPort);
  return PORT_COLORS[p?.type || 'any'] || '#ff9a52';
}

function edgesSvgHtml(app, temp = null) {
  const comp = app.comp;
  const nodes = comp.nodes?.nodes || [];
  const nmap = new Map(nodes.map((n) => [n.id, n]));
  const collapsedIds = new Set();
  for (const g of comp.nodes?.groups || []) if (g.collapsed) for (const id of g.nodeIds) collapsedIds.add(id);
  let html = '';
  for (const e of comp.nodes?.edges || []) {
    if (collapsedIds.has(e.fromNode) || collapsedIds.has(e.toNode)) continue;
    const from = nmap.get(e.fromNode), to = nmap.get(e.toNode);
    if (!from || !to) continue;
    const p1 = portPos(from, e.fromPort, true), p2 = portPos(to, e.toPort, false);
    const d = edgePath(p1, p2);
    const col = edgeColor(comp, e);
    const sel = app.selectedEdgeId === e.id;
    html += `<path class="edge-hit" d="${d}" data-edge-id="${esc(e.id)}"></path>`;
    html += `<path class="edge ${sel ? 'selected' : ''}" d="${d}" stroke="${col}" data-edge-id="${esc(e.id)}"></path>`;
  }
  if (temp && temp.from) {
    const d = edgePath(temp.from, temp.to);
    html += `<path class="edge temp" d="${d}" stroke="${temp.color || '#ffb266'}"></path>`;
  }
  return html;
}

function computeSummaries(app) {
  const comp = app.comp;
  const ctx = createEvalContext(comp, app.time);
  const map = new Map();
  for (const node of comp.nodes?.nodes || []) {
    let res = null;
    try { res = evaluateNode(comp, node.id, null, ctx, app.time); } catch (e) { res = null; }
    let summary = nodeResultSummary(res);
    let err = null;
    if (ctx.nodeErrors && ctx.nodeErrors.length) {
      const last = ctx.nodeErrors[ctx.nodeErrors.length - 1];
      if (last.nodeId === node.id) err = last.message;
    }
    if (!res && (node.type === 'display' || node.type === 'emit' || node.type === 'collide')) {
      summary = '未连接输入';
    }
    map.set(node.id, { summary, err, res });
  }
  app._nodeSummaries = map;
  return map;
}

function libHtml() {
  let html = '<div class="node-lib">';
  for (const grp of NODE_GROUPS) {
    html += `<div class="node-lib-group"><div class="node-lib-title">${grp}</div>`;
    for (const [type, def] of Object.entries(NODE_DEFS)) {
      if (def.cat !== grp) continue;
      html += `<button class="node-lib-btn" data-add-node="${type}"><span class="node-lib-dot" style="background:${def.color}"></span>${esc(def.title)}</button>`;
    }
    html += '</div>';
  }
  html += '</div>';
  return html;
}

function nodeHtml(app, node, summary, selected, hidden) {
  const def = NODE_DEFS[node.type];
  if (!def) return '';
  const inputs = def.inputs || [], outputs = def.outputs || [];
  let ports = '';
  for (const p of inputs) {
    ports += `<div class="node-port-row in"><span class="node-port-dot in" data-node-id="${esc(node.id)}" data-port-id="${esc(p.id)}" data-dir="in" style="--port-color:${PORT_COLORS[p.type] || '#aab3c2'}" title="${esc(p.label)} · ${p.type}"></span><span class="port-name">${esc(p.label)}</span></div>`;
  }
  for (const p of outputs) {
    ports += `<div class="node-port-row out"><span class="node-port-dot out" data-node-id="${esc(node.id)}" data-port-id="${esc(p.id)}" data-dir="out" style="--port-color:${PORT_COLORS[p.type] || '#aab3c2'}" title="${esc(p.label)} · ${p.type}"></span><span class="port-name">${esc(p.label)}</span></div>`;
  }
  const sum = summary?.err ? `⚠ ${summary.err}` : (summary?.summary || '—');
  return `<div class="node-card ${selected ? 'selected' : ''} ${hidden ? 'collapsed-member' : ''}" data-node-id="${esc(node.id)}" style="left:${node.x}px;top:${node.y}px;--node-color:${def.color}">
    <div class="node-head" data-node-drag="${esc(node.id)}"><span class="node-dot"></span><span class="node-title" title="${esc(node.name)}">${esc(node.name)}</span><span class="node-tag">${esc(def.cat)}</span></div>
    <div class="node-ports">${ports}</div>
    <div class="node-summary ${summary?.err ? 'error' : ''}" data-node-summary="${esc(node.id)}" title="${esc(sum)}">${esc(sum)}</div>
  </div>`;
}

function groupHtml(app, comp, g) {
  const nodes = comp.nodes.nodes.filter((n) => g.nodeIds.includes(n.id));
  if (!nodes.length) return '';
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const n of nodes) {
    minX = Math.min(minX, n.x); minY = Math.min(minY, n.y);
    maxX = Math.max(maxX, n.x + NODE_W); maxY = Math.max(maxY, n.y + nodeHeight(n));
  }
  const pad = 20;
  const x = minX - pad, y = minY - pad - 6, w = maxX - minX + pad * 2, h = maxY - minY + pad * 2 + 6;
  const sel = app.selectedGroupId === g.id;
  if (g.collapsed) {
    const cw = clamp(w, 168, 250), ch = 50;
    return `<div class="node-group collapsed" data-group-id="${esc(g.id)}" style="left:${x}px;top:${y}px;width:${cw}px;height:${ch}px;border-color:${sel ? '#ffb266' : 'rgba(255,138,61,0.42)'}">
      <div class="node-group-head">▣ ${esc(g.name)} · ${g.nodeIds.length} 节点
        <button data-group-toggle="${esc(g.id)}">展开</button>
      </div>
      <div class="ng-collapsed" title="${esc(nodes.map((n) => n.name).join(' · '))}">${esc(nodes.slice(0, 2).map((n) => n.name).join(' · '))}${nodes.length > 2 ? ' …' : ''}</div>
    </div>`;
  }
  return `<div class="node-group" data-group-id="${esc(g.id)}" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;border-color:${sel ? '#ffb266' : 'rgba(255,138,61,0.42)'}">
    <div class="node-group-head">▣ ${esc(g.name)} · ${g.nodeIds.length} 节点
      <button data-group-toggle="${esc(g.id)}">${g.collapsed ? '展开' : '收起'}</button>
    </div>
  </div>`;
}

export function renderNodeControls(app) {
  const host = document.getElementById('dockControls');
  if (!host) return;
  const comp = app.comp;
  host.innerHTML = `
    <span class="ctrl-label">节点图</span>
    <span class="ctrl-label" style="color:var(--text2)">${(comp.nodes?.nodes || []).length} 节点 / ${(comp.nodes?.edges || []).length} 连线${(comp.nodes?.groups || []).length ? ` / ${comp.nodes.groups.length} 组` : ''}</span>
    <span class="ctrl-sep"></span>
    <span class="ctrl-label">点击节点查看参数 · 拖动端口连接 · 输出可分支</span>
  `;
}

export function renderNodes(app) {
  const host = document.getElementById('nodesView');
  if (!host) return;
  const comp = app.comp;
  if (!comp.nodes) comp.nodes = { nodes: [], edges: [], groups: [] };
  const summaries = computeSummaries(app);
  const groups = comp.nodes.groups || [];
  const collapsedIds = new Set();
  for (const g of groups) if (g.collapsed) for (const id of g.nodeIds) collapsedIds.add(id);
  const selIds = app.selectedNodeIds && app.selectedNodeIds.size ? app.selectedNodeIds : (app.selectedNodeId ? new Set([app.selectedNodeId]) : new Set());
  const nodesHtml = (comp.nodes.nodes || []).map((n) => nodeHtml(app, n, summaries.get(n.id), selIds.has(n.id) || app.selectedNodeId === n.id, collapsedIds.has(n.id))).join('');
  const groupsHtml = groups.map((g) => groupHtml(app, comp, g)).join('');
  const view = app.nodeView;
  const counts = `${(comp.nodes.nodes || []).length} 节点 · ${(comp.nodes.edges || []).length} 连线`;
  host.innerHTML = `
    <div class="node-toolbar">
      <button class="ctrl-btn ${app.nodeLibOpen ? 'active' : ''}" data-node-act="lib">＋ 节点</button>
      <button class="ctrl-btn" data-node-act="dup" title="复制所选节点">复制</button>
      <button class="ctrl-btn" data-node-act="group" title="封装所选节点为节点组 (Ctrl+G)">成组</button>
      <button class="ctrl-btn" data-node-act="ungroup" title="解散所选节点组">解组</button>
      <button class="ctrl-btn" data-node-act="delete" title="删除所选节点 / 连线 (Delete)">删除</button>
      <span class="ctrl-sep"></span>
      <button class="ctrl-btn" data-node-act="fit" title="适应窗口">适应视图</button>
      <span class="ctrl-label" style="margin-left:4px">${esc(app.selectedNodeId ? `已选：${comp.nodes.nodes.find((n) => n.id === app.selectedNodeId)?.name || ''}` : counts)}</span>
    </div>
    ${app.nodeLibOpen ? libHtml() : ''}
    <div class="node-canvas" id="nodeCanvas">
      <div class="node-world" id="nodeWorld" style="transform:translate(${view.x}px,${view.y}px) scale(${view.scale})">
        <svg class="node-edges" id="nodeEdges" xmlns="http://www.w3.org/2000/svg">${edgesSvgHtml(app)}</svg>
        ${groupsHtml}
        ${nodesHtml || '<div style="position:absolute;left:60px;top:80px;color:#566076;font-size:12px">节点图为空，点击「＋ 节点」创建输入几何、挤出、变形与使用端。</div>'}
      </div>
      <div class="node-legend">
        <span><i style="background:${PORT_COLORS.geometry}"></i>几何</span>
        <span><i style="background:${PORT_COLORS.scalar}"></i>标量</span>
        <span><i style="background:${PORT_COLORS.vector}"></i>向量</span>
        <span><i style="background:${PORT_COLORS.color}"></i>颜色</span>
        <span><i style="background:${PORT_COLORS.field}"></i>场</span>
      </div>
      <div class="node-zoom" id="nodeZoom">${Math.round(view.scale * 100)}% · 拖动空白平移 · 滚轮缩放</div>
    </div>
  `;
}

export function refreshNodeSummaries(app) {
  if (app.bottomTab !== 'nodes') return;
  const host = document.getElementById('nodesView');
  if (!host) return;
  const summaries = computeSummaries(app);
  for (const [id, s] of summaries) {
    const el = host.querySelector(`[data-node-summary="${CSS.escape(id)}"]`);
    if (!el) continue;
    const text = s.err ? `⚠ ${s.err}` : (s.summary || '—');
    el.textContent = text;
    el.title = text;
    el.classList.toggle('error', !!s.err);
  }
}

function updateWorldTransform(app) {
  const world = document.getElementById('nodeWorld');
  if (world) world.style.transform = `translate(${app.nodeView.x}px,${app.nodeView.y}px) scale(${app.nodeView.scale})`;
  const z = document.getElementById('nodeZoom');
  if (z) z.textContent = `${Math.round(app.nodeView.scale * 100)}% · 拖动空白平移 · 滚轮缩放`;
}
function updateEdgesOnly(app, temp = null) {
  const svg = document.getElementById('nodeEdges');
  if (svg) svg.innerHTML = edgesSvgHtml(app, temp);
}
function pointToWorld(app, clientX, clientY) {
  const canvas = document.getElementById('nodeCanvas');
  const rect = canvas.getBoundingClientRect();
  return { x: (clientX - rect.left - app.nodeView.x) / app.nodeView.scale, y: (clientY - rect.top - app.nodeView.y) / app.nodeView.scale };
}

function addEdgeWithUndo(app, fromNode, fromPort, toNode, toPort, snapshotBefore) {
  const comp = app.comp;
  const remove = comp.nodes.edges.filter((e) => e.toNode === toNode && e.toPort === toPort);
  comp.nodes.edges = comp.nodes.edges.filter((e) => !(e.toNode === toNode && e.toPort === toPort));
  comp.nodes.edges.push(newEdge(fromNode, fromPort, toNode, toPort));
  if (snapshotBefore) app.pushUndoSnapshot(snapshotBefore);
  app.simCache.clear();
  renderNodes(app);
  refreshNodeSummaries(app);
  app.requestRender();
}

export function bindNodes(app) {
  const host = document.getElementById('nodesView');
  if (!host) return;

  host.addEventListener('click', (e) => {
    const toolbarBtn = e.target.closest('[data-node-act]');
    if (toolbarBtn) {
      const act = toolbarBtn.dataset.nodeAct;
      if (act === 'lib') { app.nodeLibOpen = !app.nodeLibOpen; renderNodes(app); return; }
      if (act === 'dup') {
        if (!app.selectedNodeId) { app.toast('请先选择一个节点', 'warn'); return; }
        const comp = app.comp;
        const src = comp.nodes.nodes.find((n) => n.id === app.selectedNodeId);
        if (!src) return;
        const before = app.snapshot();
        const cp = JSON.parse(JSON.stringify(src));
        cp.id = uid('node'); cp.name = src.name + ' 副本'; cp.x = src.x + 26; cp.y = src.y + 26;
        comp.nodes.nodes.push(cp);
        app.selectedNodeId = cp.id; app.selectedEdgeId = null;
        app.pushUndoSnapshot(before);
        app.nodeLibOpen = false;
        renderNodes(app); app.renderInspector(); app.requestRender();
        app.toast('已复制节点');
        return;
      }
      if (act === 'group') { app.groupSelectedNodes(); return; }
      if (act === 'ungroup') { app.ungroupSelected(); return; }
      if (act === 'delete') {
        if (app.selectedEdgeId) { app.deleteEdge(app.selectedEdgeId); return; }
        app.deleteSelectedNode(); return;
      }
      if (act === 'fit') {
        fitNodeView(app, true);
        return;
      }
    }
    const addNodeBtn = e.target.closest('[data-add-node]');
    if (addNodeBtn) {
      e.stopPropagation();
      const type = addNodeBtn.dataset.addNode;
      addNodeAtCenter(app, type);
      return;
    }
    const toggleGroup = e.target.closest('[data-group-toggle]');
    if (toggleGroup) {
      e.stopPropagation();
      const gid = toggleGroup.dataset.groupToggle;
      app.commit(() => {
        const g = (app.comp.nodes.groups || []).find((gg) => gg.id === gid);
        if (g) g.collapsed = !g.collapsed;
      });
      return;
    }
    const edgeEl = e.target.closest('[data-edge-id]');
    if (edgeEl) {
      e.stopPropagation();
      app.selectedEdgeId = edgeEl.dataset.edgeId;
      app.selectedNodeId = null;
      renderNodes(app);
      app.toast('已选中连线，按 Delete 断开');
      return;
    }
    const groupEl = e.target.closest('[data-group-id]');
    if (groupEl && !e.target.closest('.node-card') && !e.target.closest('.node-group-head')) {
      app.selectedGroupId = groupEl.dataset.groupId;
      renderNodes(app);
      return;
    }
    const card = e.target.closest('.node-card');
    if (card && !e.target.closest('[data-node-drag]') && !e.target.closest('.node-port-dot')) {
      app.selectNode(card.dataset.nodeId, e.shiftKey || e.ctrlKey || e.metaKey);
      return;
    }
    const canvas = e.target.closest('#nodeCanvas');
    if (canvas && !e.target.closest('.node-card') && !e.target.closest('.node-lib') && !e.target.closest('.node-group')) {
      app.nodeLibOpen = false;
      if (app.selectedNodeId || app.selectedEdgeId || app.selectedGroupId) {
        app.selectedNodeId = null; app.selectedEdgeId = null; app.selectedGroupId = null;
        renderNodes(app); app.renderInspector(); app.requestRender();
      } else renderNodes(app);
    }
  });

  host.addEventListener('dblclick', (e) => {
    const card = e.target.closest('.node-card');
    if (!card) return;
    const node = app.comp.nodes.nodes.find((n) => n.id === card.dataset.nodeId);
    if (!node) return;
    if (node.params?.targetLayerId) {
      const l = findLayer(app.comp, node.params.targetLayerId);
      if (l) { app.selectLayer(l.id); return; }
    }
    if (node.type === 'field' && node.params?.fieldId) app.selectField(node.params.fieldId);
  });

  host.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const port = e.target.closest('.node-port-dot');
    if (port) {
      e.preventDefault(); e.stopPropagation();
      const comp = app.comp;
      const fromNodeId = port.dataset.nodeId, fromPortId = port.dataset.portId, dir = port.dataset.dir;
      const fromNode = comp.nodes.nodes.find((n) => n.id === fromNodeId);
      if (!fromNode) return;
      const startPos = portPos(fromNode, fromPortId, dir === 'out');
      const before = app.snapshot();
      const temp = { from: dir === 'out' ? startPos : null, to: startPos, color: dir === 'out' ? (PORT_COLORS[defPortType(fromNode, fromPortId, true)] || '#ffb266') : '#b0b7c5' };
      const move = (ev) => {
        const w = pointToWorld(app, ev.clientX, ev.clientY);
        if (dir === 'out') temp.to = w; else temp.from = w;
        updateEdgesOnly(app, dir === 'out' ? temp : { from: w, to: startPos, color: '#b0b7c5' });
      };
      const up = (ev) => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        updateEdgesOnly(app);
        const el = document.elementFromPoint(ev.clientX, ev.clientY);
        const targetPort = el?.closest?.('.node-port-dot');
        if (targetPort) {
          const toNodeId = targetPort.dataset.nodeId, toPortId = targetPort.dataset.portId, toDir = targetPort.dataset.dir;
          if (toDir === dir) { app.toast('端口类型相同，需要连接到另一侧的输入/输出端口', 'warn'); return; }
          let aNode = fromNodeId, aPort = fromPortId, bNode = toNodeId, bPort = toPortId;
          if (dir === 'in') { aNode = toNodeId; aPort = toPortId; bNode = fromNodeId; bPort = fromPortId; }
          if (aNode === bNode) { app.toast('不能连接同一个节点', 'warn'); return; }
          if (!isTypeCompatible(comp, aNode, aPort, bNode, bPort)) {
            app.toast('端口类型不匹配：只能连接同类端口（几何/标量/向量/颜色/场）', 'error');
            return;
          }
          if (wouldCycle(comp, aNode, bNode)) { app.toast('无法连接：会形成节点循环', 'error'); return; }
          addEdgeWithUndo(app, aNode, aPort, bNode, bPort, before);
          app.toast('已连接节点', 'ok');
        } else {
          // 从已连接的输入端口拖出并释放到空白处 → 断开该输入
          if (dir === 'in') {
            const existing = findEdgeAtPort(comp, fromNodeId, fromPortId);
            if (existing) {
              comp.nodes.edges = comp.nodes.edges.filter((ed) => ed.id !== existing.id);
              app.pushUndoSnapshot(before);
              app.simCache.clear();
              renderNodes(app); refreshNodeSummaries(app); app.requestRender();
              app.toast('已断开连接');
            }
          }
        }
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      return;
    }
    const head = e.target.closest('[data-node-drag]');
    if (head) {
      e.preventDefault(); e.stopPropagation();
      const nodeId = head.dataset.nodeDrag;
      const node = app.comp.nodes.nodes.find((n) => n.id === nodeId);
      if (!node) return;
      if (e.shiftKey || e.ctrlKey || e.metaKey) {
        app.selectNode(nodeId, true);
        return;
      }
      app.selectedEdgeId = null; app.selectedGroupId = null;
      if (!app.selectedNodeIds || !app.selectedNodeIds.has(nodeId)) app.selectedNodeId = nodeId;
      else app._selectedNodeId = nodeId;
      const dragIds = app.selectedNodeIds && app.selectedNodeIds.size ? [...app.selectedNodeIds] : [nodeId];
      if (!dragIds.includes(nodeId)) dragIds.push(nodeId);
      host.querySelectorAll('.node-card.selected').forEach((c) => c.classList.remove('selected'));
      const cards = dragIds.map((id) => host.querySelector(`.node-card[data-node-id="${id}"]`)).filter(Boolean);
      cards.forEach((c) => c.classList.add('selected'));
      host.querySelectorAll('.node-edges .edge.selected').forEach((p) => p.classList.remove('selected'));
      const startX = e.clientX, startY = e.clientY;
      const orig = dragIds.map((id) => {
        const n = app.comp.nodes.nodes.find((nn) => nn.id === id);
        return n ? { node: n, x: n.x, y: n.y, card: host.querySelector(`.node-card[data-node-id="${id}"]`) } : null;
      }).filter(Boolean);
      let dragging = false;
      const move = (ev) => {
        if (!dragging && Math.hypot(ev.clientX - startX, ev.clientY - startY) > 3) { dragging = true; app.beginTx(); }
        if (!dragging) return;
        for (const o of orig) {
          o.node.x = o.x + (ev.clientX - startX) / app.nodeView.scale;
          o.node.y = o.y + (ev.clientY - startY) / app.nodeView.scale;
          if (o.card) { o.card.style.left = o.node.x + 'px'; o.card.style.top = o.node.y + 'px'; }
        }
        updateEdgesOnly(app);
      };
      const up = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        if (dragging) {
          app.endTx();
          app.renderAll?.();
          renderNodes(app);
          app.renderInspector();
          app.requestRender();
          refreshNodeSummaries(app);
        } else {
          app.renderInspector();
          renderNodes(app);
          app.requestRender();
        }
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      return;
    }
    const groupEl2 = e.target.closest('.node-group');
    if (groupEl2 && !e.target.closest('.node-card') && !e.target.closest('[data-group-toggle]')) {
      e.preventDefault();
      const gid = groupEl2.dataset.groupId;
      const g = (app.comp.nodes.groups || []).find((gg) => gg.id === gid);
      if (!g) return;
      app.selectedGroupId = gid;
      app.selectedNodeId = null;
      app.selectedEdgeId = null;
      host.querySelectorAll('.node-group').forEach((el) => el.classList.toggle('selected-group', el === groupEl2));
      const startX = e.clientX, startY = e.clientY;
      const orig = g.nodeIds.map((id) => {
        const n = app.comp.nodes.nodes.find((nn) => nn.id === id);
        return n ? { node: n, x: n.x, y: n.y, card: host.querySelector(`.node-card[data-node-id="${id}"]`) } : null;
      }).filter(Boolean);
      let dragging = false;
      const move = (ev) => {
        if (!dragging && Math.hypot(ev.clientX - startX, ev.clientY - startY) > 3) { dragging = true; app.beginTx(); }
        if (!dragging) return;
        for (const o of orig) {
          o.node.x = o.x + (ev.clientX - startX) / app.nodeView.scale;
          o.node.y = o.y + (ev.clientY - startY) / app.nodeView.scale;
          if (o.card) { o.card.style.left = o.node.x + 'px'; o.card.style.top = o.node.y + 'px'; }
        }
        updateEdgesOnly(app);
      };
      const up = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        if (dragging) { app.endTx(); renderNodes(app); refreshNodeSummaries(app); app.requestRender(); }
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      return;
    }
    const canvas = e.target.closest('#nodeCanvas');
    if (canvas && !e.target.closest('.node-card') && !e.target.closest('.node-lib') && !e.target.closest('.node-group')) {
      e.preventDefault();
      const startX = e.clientX, startY = e.clientY, ox = app.nodeView.x, oy = app.nodeView.y;
      let moved = false;
      canvas.classList.add('panning');
      const move = (ev) => {
        if (!moved && Math.hypot(ev.clientX - startX, ev.clientY - startY) > 3) moved = true;
        if (!moved) return;
        app.nodeView.x = ox + (ev.clientX - startX);
        app.nodeView.y = oy + (ev.clientY - startY);
        updateWorldTransform(app);
      };
      const up = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        canvas.classList.remove('panning');
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
    }
  });

  host.addEventListener('wheel', (e) => {
    const canvas = e.target.closest('#nodeCanvas');
    if (!canvas) return;
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left, my = e.clientY - rect.top;
    const old = app.nodeView.scale;
    const ns = clamp(old * (e.deltaY < 0 ? 1.1 : 0.9), 0.38, 1.9);
    const wx = (mx - app.nodeView.x) / old, wy = (my - app.nodeView.y) / old;
    app.nodeView.scale = ns;
    app.nodeView.x = mx - wx * ns;
    app.nodeView.y = my - wy * ns;
    updateWorldTransform(app);
  }, { passive: false });
}

function defPortType(node, portId, isOut) {
  const def = NODE_DEFS[node.type];
  const arr = isOut ? def?.outputs : def?.inputs;
  return arr?.find((p) => p.id === portId)?.type || 'any';
}

function addNodeAtCenter(app, type) {
  const comp = app.comp;
  const def = NODE_DEFS[type];
  if (!def) return;
  const canvas = document.getElementById('nodeCanvas');
  const cw = canvas ? canvas.clientWidth : 800, ch = canvas ? canvas.clientHeight : 260;
  const wx = (cw / 2 - app.nodeView.x) / app.nodeView.scale;
  const wy = (ch / 2 - app.nodeView.y) / app.nodeView.scale;
  const before = app.snapshot();
  const params = {};
  if (type === 'field' && comp.fields?.length) params.fieldId = comp.fields[0].id;
  const node = newNode(type, wx - NODE_W / 2, wy - 44, params);
  if (type === 'field') node.params.fieldId = comp.fields?.[0]?.id || '';
  comp.nodes.nodes.push(node);
  app.selectedNodeId = node.id; app.selectedGroupId = null; app.selectedEdgeId = null;
  app.nodeLibOpen = false;
  app.pushUndoSnapshot(before);
  app.simCache.clear();
  renderNodes(app);
  app.renderInspector();
  app.requestRender();
  app.toast(`已添加节点「${def.title}」；在右侧属性面板调整参数并连接端口`);
}

export function fitNodeView(app, rerender = true) {
  const comp = app.comp;
  const nodes = comp.nodes?.nodes || [];
  if (!nodes.length) { app.nodeView = { x: 24, y: 26, scale: 1 }; if (rerender) renderNodes(app); return; }
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const n of nodes) { minX = Math.min(minX, n.x); minY = Math.min(minY, n.y); maxX = Math.max(maxX, n.x + NODE_W); maxY = Math.max(maxY, n.y + nodeHeight(n)); }
  const canvas = document.getElementById('nodeCanvas');
  const cw = canvas ? canvas.clientWidth : 800, ch = canvas ? canvas.clientHeight : 260;
  if (cw < 20 || ch < 20) return;
  const w = maxX - minX + 50, h = maxY - minY + 46;
  const scale = clamp(Math.min(cw / w, ch / h, 1.05), 0.35, 1.1);
  app.nodeView = {
    scale,
    x: (cw - (maxX - minX) * scale) / 2 - minX * scale,
    y: (ch - (maxY - minY) * scale) / 2 - minY * scale,
  };
  if (rerender) renderNodes(app);
}
