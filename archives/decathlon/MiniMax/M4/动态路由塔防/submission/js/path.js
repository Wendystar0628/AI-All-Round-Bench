// 网格寻路：带方向状态的 Dijkstra（轻微转向惩罚，让路线更自然），多源（所有出口）。
// 纯逻辑，不依赖 DOM / three.js。

export const DR = [-1, 0, 1, 0]; // 北 东 南 西
export const DC = [0, 1, 0, -1];
export const NONE = 4;
const TURN = 0.02;

class Heap {
  constructor() { this.k = []; this.v = []; }
  get size() { return this.k.length; }
  clear() { this.k.length = 0; this.v.length = 0; }
  push(key, val) {
    const k = this.k, v = this.v;
    let i = k.length;
    k.push(key); v.push(val);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (k[p] <= key) break;
      k[i] = k[p]; v[i] = v[p];
      i = p;
    }
    k[i] = key; v[i] = val;
  }
  pop() {
    const k = this.k, v = this.v;
    const topK = k[0], topV = v[0];
    const lastK = k.pop(), lastV = v.pop();
    const n = k.length;
    if (n > 0) {
      let i = 0;
      for (;;) {
        let c = i * 2 + 1;
        if (c >= n) break;
        if (c + 1 < n && k[c + 1] < k[c]) c++;
        if (k[c] >= lastK) break;
        k[i] = k[c]; v[i] = v[c];
        i = c;
      }
      k[i] = lastK; v[i] = lastV;
    }
    this.topKey = topK;
    return topV;
  }
}

export class Field {
  constructor(cols, rows) {
    this.cols = cols; this.rows = rows;
    this.n = cols * rows;
    this.dist = new Float64Array(this.n * 5);
    this.next = new Int32Array(this.n * 5);
    this.heap = new Heap();
    this.passable = null; this.cost = null;
  }

  // passable: Uint8Array(n)，cost: Float32Array(n)（进入该格的代价），isExit: Uint8Array(n)
  // 状态 (cell, dir)：dir 表示到达该格时的行进方向，NONE 表示从该格出发。
  // 反向搜索：对状态 (cell, dir)，前一步是从 p = cell - dir 方向的反方向格走到 cell，
  // 到达 p 时的方向 pd 可以是任意方向（转向有微小惩罚）。
  compute(passable, cost, isExit) {
    const { cols, rows, n, dist, next, heap } = this;
    this.passable = passable; this.cost = cost;
    dist.fill(Infinity); next.fill(-1);
    heap.clear();
    for (let i = 0; i < n; i++) {
      if (isExit[i]) { const s = i * 5 + NONE; dist[s] = 0; heap.push(0, s); }
    }
    while (heap.size) {
      const s = heap.pop();
      const d = heap.topKey;
      if (d > dist[s]) continue;
      const cell = (s / 5) | 0, dir = s % 5;
      const c = cell % cols, r = (cell / cols) | 0;
      const enter = cost[cell];
      const lo = dir === NONE ? 0 : dir, hi = dir === NONE ? 3 : dir;
      for (let nd = lo; nd <= hi; nd++) {
        const pc = c - DC[nd], pr = r - DR[nd];
        if (pc < 0 || pr < 0 || pc >= cols || pr >= rows) continue;
        const p = pr * cols + pc;
        if (!passable[p]) continue;
        for (let pd = 0; pd < 5; pd++) {
          const pen = (dir !== NONE && pd !== NONE && pd !== nd) ? TURN : 0;
          const nd2 = d + enter + pen;
          const ps = p * 5 + pd;
          if (nd2 < dist[ps]) { dist[ps] = nd2; next[ps] = s; heap.push(nd2, ps); }
        }
      }
    }
  }

  // 从 cell 出发（未指定方向）的最小代价；不可达返回 Infinity
  startCost(cell) { return this.dist[cell * 5 + NONE]; }

  isExitCell(cell) { return this.dist[cell * 5 + NONE] === 0; }

  // 出发后的第一步状态 (下一格, 行进方向)
  startState(cell) { return this.next[cell * 5 + NONE]; }

  // 完整路线（含起点与出口）；不可达返回 null
  route(cell) {
    if (this.startCost(cell) === Infinity) return null;
    const cells = [cell];
    let s = this.next[cell * 5 + NONE];
    let guard = this.n * 2;
    while (s !== -1 && guard-- > 0) {
      cells.push((s / 5) | 0);
      if (this.dist[s] === 0) break;
      s = this.next[s];
    }
    return cells;
  }

  // 从状态 s（cell,dir）开始的后续路线：s 所在格之后的各格，最后一格是出口
  routeFromState(s) {
    const out = [];
    let guard = this.n * 2;
    s = this.next[s];
    while (s !== -1 && guard-- > 0) {
      out.push((s / 5) | 0);
      if (this.dist[s] === 0) break; // 出口格
      s = this.next[s];
    }
    return out;
  }
}

// 独立的前向搜索：从 start 出发（start 本身即使被封锁也允许），到任意出口的最短路线。
// 用于被困在黑洞/锁死段上的敌人离开封锁区。
export function escapeRoute(cols, rows, start, passable, cost, isExit) {
  const n = cols * rows;
  const dist = new Float32Array(n).fill(Infinity);
  const prev = new Int32Array(n).fill(-1);
  const heap = new Heap();
  dist[start] = 0; heap.push(0, start);
  let goal = -1;
  while (heap.size) {
    const cell = heap.pop();
    const d = heap.topKey;
    if (d > dist[cell]) continue;
    if (isExit[cell]) { goal = cell; break; }
    const c = cell % cols, r = (cell / cols) | 0;
    for (let nd = 0; nd < 4; nd++) {
      const nc = c + DC[nd], nr = r + DR[nd];
      if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
      const p = nr * cols + nc;
      if (!passable[p]) continue;
      const v = d + cost[p];
      if (v < dist[p]) { dist[p] = v; prev[p] = cell; heap.push(v, p); }
    }
  }
  if (goal < 0) return null;
  const cells = [];
  for (let c = goal; c !== -1; c = prev[c]) cells.push(c);
  cells.reverse();
  return cells; // 含起点与出口
}
