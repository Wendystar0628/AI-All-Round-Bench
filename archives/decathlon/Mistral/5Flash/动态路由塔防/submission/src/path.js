// 网格与寻路：Dijkstra、动态通行、连通性校验。
// 纯逻辑模块，不依赖 three.js。
import { CELL } from './util.js';

export const T = {
  VOID: '.', LINK: '#', OLD: '=', PLATFORM: 'P', NODE: 'N',
  OBSTACLE: 'O', AIRGAP: 'G', PUBLIC: '~',
};

const BASE_COST = { '#': 1, 'N': 1, '=': 2.5, 'A': 1, 'B': 1, 'C': 1, 'X': 1, 'Y': 1 };
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export class Grid {
  constructor(mapDef) {
    this.def = mapDef;
    this.H = mapDef.grid.length;
    this.W = mapDef.grid[0].length;
    this.rows = mapDef.grid;
    this.entrances = mapDef.entrances;
    this.exits = mapDef.exits;
    this.nodes = mapDef.nodes.map((n, i) => ({ ...n, id: 'n' + i, key: n.x + ',' + n.y }));
    this.nodeByKey = new Map(this.nodes.map(n => [n.key, n]));
  }
  at(x, y) {
    if (x < 0 || y < 0 || x >= this.W || y >= this.H) return '.';
    return this.rows[y][x];
  }
  key(x, y) { return x + ',' + y; }
  // 世界坐标 <-> 格子
  cellToWorld(x, y) {
    return { x: (x - (this.W - 1) / 2) * CELL, z: (y - (this.H - 1) / 2) * CELL };
  }
  worldToCell(wx, wz) {
    return {
      x: Math.round(wx / CELL + (this.W - 1) / 2),
      y: Math.round(wz / CELL + (this.H - 1) / 2),
    };
  }
  isRoadChar(c) { return c in BASE_COST; }
  // blocked: Set of "x,y"; costMods: Map "x,y" -> cost override
  passable(x, y, blocked) {
    const c = this.at(x, y);
    if (!this.isRoadChar(c)) return false;
    if (blocked && blocked.has(this.key(x, y))) return false;
    return true;
  }
  cost(x, y, costMods) {
    const k = this.key(x, y);
    if (costMods && costMods.has(k)) return costMods.get(k);
    return BASE_COST[this.at(x, y)] ?? 1;
  }
  // 从 start 格到任意一个出口的最短路；返回 {path:[{x,y}], cost, exitKey} 或 null
  findPath(start, blocked, costMods, opts = {}) {
    const dist = new Map(), prev = new Map();
    const sk = this.key(start.x, start.y);
    if (!this.passable(start.x, start.y, blocked) && !opts.forceStart) return null;
    dist.set(sk, 0);
    const pq = [[0, start.x, start.y]];
    const exitKeys = new Set(Object.values(this.exits).map(e => this.key(e.x, e.y)));
    let bestKey = null, bestCost = Infinity;
    while (pq.length) {
      // 小地图，直接排序即可
      pq.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
      const [d, x, y] = pq.shift();
      const k = this.key(x, y);
      if (d > (dist.get(k) ?? Infinity) + 1e-9) continue;
      if (exitKeys.has(k) && d < bestCost - 1e-9) { bestCost = d; bestKey = k; }
      for (const [dx, dy] of DIRS) {
        const nx = x + dx, ny = y + dy;
        if (!this.passable(nx, ny, blocked)) continue;
        const nd = d + this.cost(nx, ny, costMods);
        const nk = this.key(nx, ny);
        if (nd < (dist.get(nk) ?? Infinity) - 1e-9) {
          dist.set(nk, nd); prev.set(nk, k);
          pq.push([nd, nx, ny]);
        }
      }
    }
    if (!bestKey) return null;
    const path = [];
    let cur = bestKey;
    while (cur) {
      const [x, y] = cur.split(',').map(Number);
      path.push({ x, y });
      cur = prev.get(cur);
    }
    path.reverse();
    const exitKey = Object.keys(this.exits).find(k => this.key(this.exits[k].x, this.exits[k].y) === bestKey);
    return { path, cost: bestCost, exitKey };
  }
  // 各入口当前路由
  computeRoutes(blocked, costMods) {
    const routes = {};
    for (const [k, e] of Object.entries(this.entrances)) {
      const r = this.findPath(e, blocked, costMods);
      routes[k] = r ? { path: r.path, cost: r.cost, exitKey: r.exitKey } : null;
    }
    return routes;
  }
  // 连通性校验：所有入口 + 给定格子（场上地面敌人所在格）都必须能到某个出口
  connectivity(blocked, costMods, extraStarts = []) {
    for (const [k, e] of Object.entries(this.entrances)) {
      if (!this.findPath(e, blocked, costMods)) return { ok: false, reason: `入口「${e.name}」将被封死` };
    }
    for (const s of extraStarts) {
      if (!this.passable(s.x, s.y, blocked)) continue;
      if (!this.findPath(s, blocked, costMods)) return { ok: false, reason: `场上敌人的退路将被封死 (${s.x},${s.y})` };
    }
    return { ok: true };
  }
}
