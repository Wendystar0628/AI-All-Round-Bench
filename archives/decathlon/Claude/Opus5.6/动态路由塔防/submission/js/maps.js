// 地图数据、网格解析与寻路。纯逻辑，不依赖渲染。
// 图例：# 链路  = 旧链路  1-9 交换节点  A/B/C 入口  X/Y 出口  P 设备平台  . 虚空  小写字母 障碍设施

export const LEGACY_COST = 2;      // 旧链路通行代价（速度减半）
const DIRS = [[0, 1], [1, 0], [-1, 0], [0, -1]];

export const MAPS = [
  {
    id: 'intranet', index: 1, name: '分段内网', kind: '企业网', code: 'SEG-NET / 10.20.0.0',
    waves: 14, bossId: 'puppet',
    grid: [
      '.....AP.........PB.....',
      '....P#..P..P..########.',
      '.....#######1##P.P..P#.',
      '.P####PzPzzP#.P..s.t.#.',
      '..=.P#.dd.d.#PsPPs.t.#.',
      '.c=P.#======#####P####P',
      '.c=.P#P.dd.P.ss.#.#Pt..',
      '..=..2Pd.ddPPssP3P#.tt.',
      '.P=cP#Pd..P.ss.P#.####.',
      '..=c.#.PdP.P.P.P#P..P#.',
      '.P===######4##########P',
      '..#.P..PsP.#.PsP.t.P.#.',
      '..####################.',
      '....P...P.kXk.P...P....',
    ],
    entries: {
      A: { name: '门户网站', short: '门户' },
      B: { name: '邮件网关', short: '邮件' },
    },
    exits: { X: { name: '核心数据库', short: '核心库' } },
    nodeNames: { 1: 'DMZ 汇接', 2: '西边界节点', 3: '东边界节点', 4: '核心前置节点' },
    zones: [
      { name: 'DMZ 互联', x: 9.5, y: 0.95 }, { name: '办公网段', x: 8.4, y: 7.75 }, { name: '旧系统网段', x: 0.4, y: 11.1 }, { name: '灾备环', x: 20.4, y: 13.1 },
    ],
    brief: '两个互联网入口接入 DMZ，经办公网段与业务网段汇向南端核心库。',
    traits: ['双入口 · 单出口', '4 个交换节点', '合流与绕行的取舍'],
    detail: 'A 走西侧办公网段，B 经 DMZ 汇接转入东侧业务网段，两股流量在核心前置节点会合。隔离西边界，A 会沿 DMZ 互联并入 B 的道路；隔离核心前置，流量分别压向旧系统网段与灾备环。',
    start: { compute: 420, intel: 8 }, tip: 'A、B 在核心前置节点会合，先守住会合点最省算力。隔离西边界节点能让 A 更早并入 B 的道路。',
    theme: 'intranet',
  },
  {
    id: 'backbone', index: 2, name: '骨干流域', kind: '跨网专线 · 双活', code: 'WAN-CORE / AS-6512',
    waves: 15, bossId: 'mirage',
    grid: [
      '.........B..........a...',
      '...P...P.#P..P...P...P..',
      '.P..P.##1#######P.P.###A',
      'C######.P..P..P######.P.',
      '.P.P.P#PssP.PssPP3P..P..',
      '..a..P2Prrrrrrrrr#rrrrrr',
      'rrrrrr=rrrrrrrrrr#rrrrrr',
      'rrrrrr=rrrrrrrrrr#rrrrr.',
      'rrrrrr=rrrrr.P..P#Prrr..',
      '.##===#P.P.P######.P.dd.',
      '.#P.PP4PddP.#Ps.P5P.Pdd.',
      '.#.dd.#.dd..#.Ps.#...P..',
      '.X###########P..P#####Y.',
      '..P.P..P.P..P.....P.P...',
    ],
    entries: {
      A: { name: '互联网', short: '互联网' },
      B: { name: '云端互联', short: '云端' },
      C: { name: '分支专线', short: '分支' },
    },
    exits: { X: { name: '数据中心 X', short: '中心 X' }, Y: { name: '数据中心 Y', short: '中心 Y' } },
    nodeNames: { 1: '云端网关', 2: '北岸汇聚', 3: '隧道头端', 4: 'X 侧接入', 5: 'Y 侧接入' },
    zones: [
      { name: '公网流', x: 11.6, y: 6.4 }, { name: '旧专线', x: 4.6, y: 7.2 }, { name: '专线隧道', x: 19, y: 6.5 }, { name: '双活互联', x: 14.2, y: 13 },
    ],
    brief: '公网流横贯战场，只有旧专线与专线隧道两处跨越点通往互为备份的数据中心。',
    traits: ['三入口 · 双出口', '5 个交换节点', '跨越点的开与合'],
    detail: 'C、B 平时在北岸汇聚，经旧专线南下数据中心 X；A 走专线隧道去数据中心 Y。隔离北岸汇聚，C、B 会转向隧道，与 A 一起压向 Y；两处跨越点不能同时隔离。',
    start: { compute: 800, intel: 10 }, tip: 'C、B 走旧专线到 X，A 走隧道到 Y，两处跨越点相距很远。隔离北岸汇聚能把三路并到隧道，但 Y 要独自承压。', income: 3.6,
    theme: 'backbone', low: true,
  },
  {
    id: 'airgap', index: 3, name: '气隙深层', kind: '工控网', code: 'OT-ZONE / LEVEL 0-3',
    waves: 16, bossId: 'umbra',
    grid: [
      '..........B............',
      '....P..P.P#P..P........',
      '..tt.P..P.#.Pl.P..P.tt.',
      '..ttP###1#########.Ptt.',
      '.P..P#P.P.=..P.P.#P...P',
      'A#####.ggg=ggggg.#.p.P.',
      '.=P.P#Pggg=ggggg.#####C',
      '.=...#.ggg===ggg.#..P..',
      '.===P2Pggggg=gggP3Pbb..',
      '.P.=.#.ggggg=ggg.#.bbP.',
      '.===P#P.P...=P.P.#P....',
      '.=...#############5#P..',
      '.=pP.P.4P.P..P.lP..#.P.',
      '.======#.PllP.vv..P#P..',
      '....P..X...........Y...',
    ],
    entries: {
      A: { name: '运维跳板机', short: '跳板机' },
      B: { name: '办公网下行', short: '下行' },
      C: { name: '供应商远程维护', short: '供应商' },
    },
    exits: { X: { name: '过程控制核心', short: '过程控制' }, Y: { name: '安全联锁核心', short: '安全联锁' } },
    nodeNames: { 1: '北环节点', 2: '西通道节点', 3: '东通道节点', 4: '过程控制前置', 5: '联锁前置' },
    zones: [
      { name: '气隙', x: 9, y: 8.4 }, { name: '运维环', x: 9.6, y: 10.05 }, { name: '老工控总线', x: 1.6, y: 14 },
    ],
    brief: '运维环绕过中央气隙连通南北，两座核心隔着狭窄通道彼此牵制。',
    traits: ['三入口 · 双出口', '5 个交换节点', '两侧通道的转移'],
    detail: 'A、B 走西通道去过程控制核心，C 走东通道去安全联锁核心。封住任意一侧，流量会从运维环绕到另一侧；老工控总线是又慢又长的退路，也是木马藏不住的地方。',
    start: { compute: 920, intel: 12 }, tip: 'A、B 走西通道到 X，C 走东通道到 Y，两座核心共用一份完整度。隔离一侧，另一侧就要接下全部流量。', income: 3.6,
    theme: 'airgap', low: true,
  },
];

// 图鉴“试验台”用的小图：一条主干、一个交换节点、一条带旧链路的绕行
export const LAB = {
  id: 'lab', index: 0, name: '试验台', kind: '隔离环境', code: 'LAB / 127.0.0.1', waves: 1, bossId: 'puppet',
  grid: [
    '...s.......t.',
    '....P.P.P....',
    'A#####1#####X',
    '..#.P.P.P.#..',
    '..#..s.ds.#..',
    '..====#####..',
    '...c.....t...',
  ],
  entries: { A: { name: '测试流量', short: '测试' } }, exits: { X: { name: '回环出口', short: '回环' } }, nodeNames: { 1: '试验节点' },
  zones: [], brief: '', traits: [], detail: '', start: { compute: 9999, intel: 999 }, theme: 'intranet',
};
export const getMap = id => id === 'lab' ? LAB : MAPS.find(m => m.id === id);

export function parseMap(m) {
  const h = m.grid.length, w = m.grid[0].length;
  const cells = [], nodes = [], entries = [], exits = [], platforms = [];
  for (let y = 0; y < h; y++) {
    if (m.grid[y].length !== w) throw new Error(`${m.id} 第 ${y} 行宽度 ${m.grid[y].length} ≠ ${w}`);
    for (let x = 0; x < w; x++) {
      const ch = m.grid[y][x]; const i = y * w + x;
      const c = { i, x, y, ch, t: '.', key: null, legacy: false, pass: false };
      if (ch === '#') { c.t = '#'; c.pass = true; }
      else if (ch === '=') { c.t = '#'; c.pass = true; c.legacy = true; }
      else if (/[1-9]/.test(ch)) { c.t = 'N'; c.pass = true; c.key = ch; c.name = m.nodeNames[ch]; nodes.push(c); }
      else if ('ABC'.includes(ch)) { c.t = 'E'; c.pass = true; c.key = ch; c.name = m.entries[ch].name; entries.push(c); }
      else if ('XY'.includes(ch)) { c.t = 'O'; c.pass = true; c.key = ch; c.name = m.exits[ch].name; exits.push(c); }
      else if (ch === 'P') { c.t = 'P'; platforms.push(c); }
      else if (ch !== '.') { c.t = 'x'; c.prop = ch; }
      cells.push(c);
    }
  }
  entries.sort((a, b) => a.key < b.key ? -1 : 1); exits.sort((a, b) => a.key < b.key ? -1 : 1);
  nodes.sort((a, b) => a.key < b.key ? -1 : 1);
  const nb = cells.map(c => DIRS.map(([dx, dy]) => {
    const x = c.x + dx, y = c.y + dy; return x >= 0 && y >= 0 && x < w && y < h ? y * w + x : -1;
  }).filter(j => j >= 0 && cells[j].pass));
  return { w, h, cells, nodes, entries, exits, platforms, nb, def: m };
}

// 以出口（或任意源集合）为起点的 Dijkstra。blocked 内的格子不能进入，但站在其中的敌人可以离开。
// cost(i)：走过格子 i 的代价
export function computeField(g, blocked, cost, sources, limit = Infinity) {
  const n = g.cells.length, dist = new Float64Array(n).fill(Infinity), next = new Int32Array(n).fill(-1);
  const cst = cost || (i => g.cells[i].legacy ? LEGACY_COST : 1);
  const src = sources || g.exits.map(e => e.i), heap = [];
  const push = (d, i) => { heap.push([d, i]); let k = heap.length - 1; while (k) { const p = (k - 1) >> 1; if (heap[p][0] < heap[k][0] || (heap[p][0] === heap[k][0] && heap[p][1] <= heap[k][1])) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
  const pop = () => { const r = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let k = 0; for (;;) { let a = 2 * k + 1; if (a >= heap.length) break; if (a + 1 < heap.length && (heap[a + 1][0] < heap[a][0] || (heap[a + 1][0] === heap[a][0] && heap[a + 1][1] < heap[a][1]))) a++; if (heap[k][0] < heap[a][0] || (heap[k][0] === heap[a][0] && heap[k][1] <= heap[a][1])) break; [heap[k], heap[a]] = [heap[a], heap[k]]; k = a; } } return r; };
  for (const s of src) if (!blocked.has(s)) { dist[s] = 0; push(0, s); }
  while (heap.length) {
    const [d, i] = pop(); if (d > dist[i] || d > limit) continue;
    for (const j of g.nb[i]) {
      if (blocked.has(j)) continue;
      const nd = d + (cst(i) + cst(j)) / 2;          // 进出各半格
      if (nd < dist[j] - 1e-9) { dist[j] = nd; next[j] = i; push(nd, j); }
    }
  }
  // 被隔离的格子：允许其中的敌人退到最近的相邻通路
  for (const b of blocked) {
    let best = Infinity, bi = -1;
    for (const j of g.nb[b]) if (!blocked.has(j) && dist[j] + 1 < best) { best = dist[j] + 1; bi = j; }
    dist[b] = best; next[b] = bi;
  }
  return { dist, next, blocked };
}

export function tracePath(g, field, start) {
  if (!(field.dist[start] < Infinity)) return null;
  const p = [start]; let i = start, guard = 0;
  while (field.next[i] >= 0 && guard++ < 999) { i = field.next[i]; p.push(i); }
  return p;
}
