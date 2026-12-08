// 地图定义、通行与路由（纯逻辑，无依赖）
export const T = { VOID: 0, LINK: 1, OLD: 2, NODE: 3, PLAT: 4, OBST: 5, ENTRY: 6, EXIT: 7, STREAM: 8, GAP: 9 };
export const PASSABLE = new Set([T.LINK, T.OLD, T.NODE, T.ENTRY, T.EXIT]);
export const OLD_COST = 2.0; // 旧链路通行代价（敌人在旧链路上速度减半）

function line(a, b, cb) {
  let [x, y] = a; const [x2, y2] = b;
  const dx = Math.sign(x2 - x), dy = Math.sign(y2 - y);
  cb(x, y);
  while (x !== x2 || y !== y2) { if (x !== x2) x += dx; else y += dy; cb(x, y); }
}

export const MAP_DEFS = [
  {
    id: 'm1', name: '分段内网', sub: '企业网 · 14 波', waves: 14, w: 22, h: 16,
    theme: { base: 0x0a1a2e, accent: 0x29d3ff, glow: 0x5cf2ff, fog: 0x06101e, link: 0x1f6f9a, plat: 0x1a2c44 },
    desc: '门户网站与邮件网关接入 DMZ，办公网段、业务网段经 DMZ 互联与一段旧链路相连，外围的旧系统网段与灾备环可绕到核心数据库。',
    paths: [
      [[3, 0], [3, 10]], [[3, 2], [14, 2]], [[14, 0], [14, 10]], [[3, 10], [14, 10]], [[11, 10], [11, 15]],
      [[3, 9], [1, 9], [1, 15], [20, 15], [20, 5], [14, 5]],
    ],
    old: [[[4, 7], [13, 7]]],
    nodes: [
      { at: [3, 5], name: '西边界节点' }, { at: [14, 3], name: 'DMZ 汇聚节点' }, { at: [14, 8], name: '业务网段节点' },
      { at: [3, 8], name: '办公网段节点' }, { at: [11, 13], name: '核心前置节点' },
    ],
    entries: [{ at: [3, 0], key: 'A', name: '门户网站' }, { at: [14, 0], key: 'B', name: '邮件网关' }],
    exits: [{ at: [11, 15], key: 'X', name: '核心数据库' }],
    obst: [[6, 4, 3, 2], [17, 0, 4, 3], [5, 11, 4, 2], [15, 11, 3, 2], [7, 13, 2, 1]],
    zones: [{ at: [6, 0], text: 'DMZ' }, { at: [6, 5], text: '办公网段' }, { at: [16, 7], text: '业务网段' }, { at: [0, 12], text: '旧系统网段' }, { at: [18, 13], text: '灾备环' }],
  },
  {
    id: 'm2', name: '骨干流域', sub: '跨网专线 · 双活数据中心 · 15 波', waves: 15, w: 24, h: 17,
    theme: { base: 0x0d1430, accent: 0xb48cff, glow: 0xd2b8ff, fog: 0x080a1e, link: 0x5a4aa8, plat: 0x1e2044 },
    desc: '公网流横贯战场，只有专线隧道与旧专线可以跨越。分支专线与云端互联平时经旧专线汇流，涌向数据中心 Y；数据中心 X 与之互为备份，互联网流量经专线隧道前往 X。',
    paths: [
      [[3, 0], [3, 3], [8, 3], [8, 12], [3, 12], [3, 16]],
      [[11, 0], [11, 3], [14, 3]], [[20, 0], [20, 3], [14, 3]], [[14, 3], [14, 5]],
      [[14, 10], [14, 16]],
      [[11, 3], [11, 1], [8, 1], [8, 3]],
      [[8, 12], [14, 12]],
    ],
    old: [[[14, 6], [14, 9]]],
    stream: { y0: 6, y1: 9 },
    bridges: [[8, 6, 8, 9, 'tunnel'], [14, 6, 14, 9, 'old']],
    nodes: [
      { at: [14, 4], name: '专线汇聚节点' }, { at: [8, 5], name: '隧道北口节点' }, { at: [5, 12], name: 'X 前置节点' },
      { at: [14, 14], name: 'Y 前置节点' },
    ],
    entries: [{ at: [3, 0], key: 'A', name: '互联网' }, { at: [11, 0], key: 'C', name: '分支专线' }, { at: [20, 0], key: 'B', name: '云端互联' }],
    exits: [{ at: [3, 16], key: 'X', name: '数据中心 X' }, { at: [14, 16], key: 'Y', name: '数据中心 Y' }],
    obst: [[0, 13, 2, 3], [7, 14, 5, 2], [17, 13, 5, 3], [15, 0, 2, 2], [5, 0, 3, 1]],
    zones: [{ at: [0, 4], text: '互联网接入' }, { at: [15, 1], text: '专线汇聚区' }, { at: [9, 7], text: '公网流' }, { at: [4, 14], text: '数据中心 X' }, { at: [18, 14], text: '数据中心 Y' }],
  },
  {
    id: 'm3', name: '气隙深层', sub: '工控网 · 16 波', waves: 16, w: 24, h: 18,
    theme: { base: 0x1a0f0a, accent: 0xffa040, glow: 0xffc070, fog: 0x0e0804, link: 0x9a5a20, plat: 0x2a1c14 },
    desc: '中央是物理气隙，运维环绕过气隙连通南北。三个入口从北、西、东接入，过程控制核心与安全联锁核心分处南侧两端，老工控总线组成较慢的支路。',
    paths: [
      [[12, 0], [12, 3]], [[6, 3], [17, 3]], [[6, 3], [6, 13]], [[17, 3], [17, 13]], [[6, 13], [17, 13]],
      [[0, 8], [6, 8]], [[23, 9], [17, 9]],
      [[9, 13], [9, 17]], [[15, 13], [15, 17]],
    ],
    old: [[[1, 9], [1, 16]], [[2, 16], [8, 16]], [[22, 10], [22, 16]], [[16, 16], [21, 16]]],
    oldLinks: [[[1, 8], [1, 8]], [[22, 9], [22, 9]]],
    gap: [8, 5, 8, 6],
    nodes: [
      { at: [17, 6], name: '运维环东北节点' }, { at: [6, 11], name: '运维环西节点' },
      { at: [17, 11], name: '运维环东节点' }, { at: [9, 14], name: '过程控制前置节点' }, { at: [15, 14], name: '安全联锁前置节点' },
    ],
    entries: [{ at: [12, 0], key: 'A', name: '运维跳板机' }, { at: [0, 8], key: 'B', name: '办公网下行' }, { at: [23, 9], key: 'C', name: '供应商远程维护' }],
    exits: [{ at: [9, 17], key: 'X', name: '过程控制核心' }, { at: [15, 17], key: 'Y', name: '安全联锁核心' }],
    obst: [[0, 0, 3, 3], [20, 0, 4, 3], [11, 15, 3, 3], [3, 4, 2, 2], [19, 5, 2, 2]],
    zones: [{ at: [9, 7], text: '物理气隙' }, { at: [7, 1], text: '运维环' }, { at: [2, 16], text: '老工控总线' }, { at: [6, 16], text: '过程控制' }, { at: [16, 15], text: '安全联锁' }],
  },
];

export function buildMap(def) {
  const { w, h } = def;
  const cells = new Uint8Array(w * h);
  const idx = (x, y) => y * w + x;
  const set = (x, y, t) => { if (x >= 0 && y >= 0 && x < w && y < h) cells[idx(x, y)] = t; };
  for (const p of def.paths) for (let i = 0; i + 1 < p.length; i++) line(p[i], p[i + 1], (x, y) => set(x, y, T.LINK));
  if (def.stream) for (let y = def.stream.y0; y <= def.stream.y1; y++) for (let x = 0; x < w; x++) if (cells[idx(x, y)] !== T.LINK) set(x, y, T.STREAM);
  for (const s of def.old || []) line(s[0], s[1], (x, y) => set(x, y, T.OLD));
  for (const s of def.oldLinks || []) line(s[0], s[1], (x, y) => set(x, y, T.OLD));
  if (def.bridges) for (const b of def.bridges) line([b[0], b[1]], [b[2], b[3]], (x, y) => set(x, y, b[4] === 'old' ? T.OLD : T.LINK));
  if (def.gap) { const [gx, gy, gw, gh] = def.gap; for (let y = gy; y < gy + gh; y++) for (let x = gx; x < gx + gw; x++) set(x, y, T.GAP); }
  const nodes = def.nodes.map((n, i) => { set(n.at[0], n.at[1], T.NODE); return { id: i, x: n.at[0], y: n.at[1], name: n.name }; });
  const entries = def.entries.map((e, i) => { set(e.at[0], e.at[1], T.ENTRY); return { id: i, x: e.at[0], y: e.at[1], key: e.key, name: e.name }; });
  const exits = def.exits.map((e, i) => { set(e.at[0], e.at[1], T.EXIT); return { id: i, x: e.at[0], y: e.at[1], key: e.key, name: e.name }; });
  // 平台：路径周围一圈
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (cells[idx(x, y)] !== T.VOID) continue;
    let near = false;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
      if (PASSABLE.has(cells[idx(xx, yy)])) near = true;
    }
    if (near) cells[idx(x, y)] = T.PLAT;
  }
  for (const [ox, oy, ow, oh] of def.obst || []) for (let y = oy; y < oy + oh; y++) for (let x = ox; x < ox + ow; x++)
    if (x < w && y < h && (cells[idx(x, y)] === T.VOID || cells[idx(x, y)] === T.PLAT)) cells[idx(x, y)] = T.OBST;
  return { def, w, h, cells, nodes, entries, exits, idx };
}

// 多源 Dijkstra：从所有出口反向计算距离。blocked: Set(cellIndex)，oldExtra: Set(cellIndex) 临时旧协议
export function computeField(m, blocked, oldExtra) {
  const N = m.w * m.h, dist = new Float32Array(N).fill(Infinity), exitOf = new Int8Array(N).fill(-1);
  const heap = [];
  const push = (d, i) => { heap.push([d, i]); let k = heap.length - 1; while (k > 0) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let s = k; if (l < heap.length && heap[l][0] < heap[s][0]) s = l; if (r < heap.length && heap[r][0] < heap[s][0]) s = r; if (s === k) break; [heap[s], heap[k]] = [heap[k], heap[s]]; k = s; } } return top; };
  for (const e of m.exits) { const i = m.idx(e.x, e.y); dist[i] = 0; exitOf[i] = e.id; push(0, i); }
  while (heap.length) {
    const [d, i] = pop(); if (d > dist[i]) continue;
    const x = i % m.w, y = (i / m.w) | 0;
    for (const [dx, dy] of DIRS) {
      const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= m.w || yy >= m.h) continue;
      const j = yy * m.w + xx, t = m.cells[j];
      if (!PASSABLE.has(t) || blocked.has(j)) continue;
      const c = cellCost(m, j, oldExtra);
      const nd = d + (c + cellCost(m, i, oldExtra)) * 0.5;
      if (nd < dist[j] - 1e-6) { dist[j] = nd; exitOf[j] = exitOf[i]; push(nd, j); }
    }
  }
  return { dist, exitOf };
}
export const DIRS = [[0, 1], [1, 0], [-1, 0], [0, -1]];
export function cellCost(m, i, oldExtra) { return (m.cells[i] === T.OLD || (oldExtra && oldExtra.has(i))) ? OLD_COST : 1; }

export function nextCell(m, field, i, blocked) {
  const x = i % m.w, y = (i / m.w) | 0; let best = -1, bd = field.dist[i];
  for (const [dx, dy] of DIRS) {
    const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= m.w || yy >= m.h) continue;
    const j = yy * m.w + xx; if (blocked && blocked.has(j)) continue;
    if (field.dist[j] < bd - 1e-6) { bd = field.dist[j]; best = j; }
  }
  return best;
}
export function routeFrom(m, field, i, blocked) {
  const out = [i]; let c = i, guard = 0;
  if (!isFinite(field.dist[i])) return null;
  while (field.dist[c] > 0 && guard++ < 999) { const n = nextCell(m, field, c, blocked); if (n < 0) break; out.push(n); c = n; }
  return out;
}
