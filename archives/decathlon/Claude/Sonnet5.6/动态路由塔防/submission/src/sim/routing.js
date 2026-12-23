// Grid parsing and flow-field routing. Costs are integers (tile cost 10, legacy 18)
// so that ties resolve identically on every machine.

export const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // N E S W
export const COST_LINK = 10;
export const COST_SLOW = 18;

export function parseMap(map) {
  const H = map.grid.length;
  const W = map.grid[0].length;
  const type = new Array(W * H);
  const entries = {};
  const exits = {};
  const nodes = [];
  for (let z = 0; z < H; z++) {
    const row = map.grid[z];
    if (row.length !== W) throw new Error(`map ${map.id}: row ${z} has length ${row.length}, expected ${W}`);
    for (let x = 0; x < W; x++) {
      const c = row[x];
      const i = z * W + x;
      let t = 'void';
      if (c === '=') t = 'link';
      else if (c === '~') t = 'legacy';
      else if (c === 'o') { t = 'node'; nodes.push(i); }
      else if (c === 'P') t = 'platform';
      else if (c === '#') t = 'obstacle';
      else if (c === '%') t = 'gap';
      else if (c === 'A' || c === 'B' || c === 'C') { t = 'entry'; entries[c] = i; }
      else if (c === 'X' || c === 'Y') { t = 'exit'; exits[c] = i; }
      type[i] = t;
    }
  }
  const neighbors = new Array(W * H);
  for (let i = 0; i < W * H; i++) {
    const x = i % W, z = (i / W) | 0;
    const list = [];
    for (const [dx, dz] of DIRS) {
      const nx = x + dx, nz = z + dz;
      if (nx < 0 || nz < 0 || nx >= W || nz >= H) continue;
      const j = nz * W + nx;
      if (isRoadType(type[j])) list.push(j);
    }
    neighbors[i] = list;
  }
  return { W, H, type, entries, exits, nodes, neighbors };
}

export function isRoadType(t) {
  return t === 'link' || t === 'legacy' || t === 'node' || t === 'entry' || t === 'exit';
}

// Binary heap keyed by (dist, tile) for deterministic order.
class Heap {
  constructor() { this.a = []; }
  push(d, i) {
    const a = this.a; a.push([d, i]); let k = a.length - 1;
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (a[p][0] < a[k][0] || (a[p][0] === a[k][0] && a[p][1] <= a[k][1])) break;
      [a[p], a[k]] = [a[k], a[p]]; k = p;
    }
  }
  pop() {
    const a = this.a; const top = a[0]; const last = a.pop();
    if (a.length) {
      a[0] = last; let k = 0;
      for (;;) {
        let l = 2 * k + 1, r = l + 1, m = k;
        const less = (u, v) => a[u][0] < a[v][0] || (a[u][0] === a[v][0] && a[u][1] < a[v][1]);
        if (l < a.length && less(l, m)) m = l;
        if (r < a.length && less(r, m)) m = r;
        if (m === k) break;
        [a[m], a[k]] = [a[k], a[m]]; k = m;
      }
    }
    return top;
  }
  get size() { return this.a.length; }
}

/**
 * Multi-source Dijkstra toward the given target tiles.
 * blocked: Set of impassable tiles; slow: Set of tiles that use the slow cost.
 * Returns dist (cost to nearest target) and next (tile to step to).
 */
export function computeFlow(grid, targets, blocked, slow, prevNext) {
  const n = grid.W * grid.H;
  const dist = new Array(n).fill(Infinity);
  const next = new Int32Array(n).fill(-1);
  const heap = new Heap();
  for (const t of targets) {
    if (blocked.has(t)) continue;
    dist[t] = 0; heap.push(0, t);
  }
  const cost = (i) => (slow.has(i) ? COST_SLOW : COST_LINK);
  while (heap.size) {
    const [d, i] = heap.pop();
    if (d > dist[i]) continue;
    for (const j of grid.neighbors[i]) {
      if (blocked.has(j)) continue;
      const nd = d + ((cost(i) + cost(j)) >> 1);
      if (nd < dist[j]) {
        dist[j] = nd; next[j] = i; heap.push(nd, j);
      } else if (nd === dist[j] && prevNext && prevNext[j] === i) {
        next[j] = i; // keep previous direction on exact ties
      }
    }
  }
  return { dist, next };
}

export function routeFrom(flow, start, maxLen = 400) {
  const path = [];
  let i = start;
  if (!Number.isFinite(flow.dist[i])) return path;
  while (i >= 0 && path.length < maxLen) {
    path.push(i);
    if (flow.dist[i] === 0) break;
    i = flow.next[i];
  }
  return path;
}
