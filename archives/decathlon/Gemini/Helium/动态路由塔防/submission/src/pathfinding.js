// Weighted Dijkstra pathfinding, connectivity anti-sealing validation, and route previews.
import { LEGACY_PATH_COST, NORMAL_PATH_COST } from './constants.js';

export const DIRS = [
  { dx: 1, dy: 0 },
  { dx: -1, dy: 0 },
  { dx: 0, dy: 1 },
  { dx: 0, dy: -1 },
];

export function keyOf(x, y) {
  return `${x},${y}`;
}

export function isWalkableTerrain(ch) {
  return ch === 'L' || ch === 'O' || ch === 'N' || ch === 'A' || ch === 'B' || ch === 'C' || ch === 'E' || ch === 'x' || ch === 'y';
}

export function getTileCost(map, x, y, dynamicState = {}) {
  const ch = map.grid[y]?.[x];
  if (!isWalkableTerrain(ch)) return Infinity;
  const k = keyOf(x, y);
  if (dynamicState.blockedNodes && dynamicState.blockedNodes.has(k)) return Infinity;
  if (dynamicState.blockedLinks && dynamicState.blockedLinks.has(k)) return Infinity;
  if (dynamicState.extraBlocked && dynamicState.extraBlocked.has(k)) return Infinity;
  if (ch === 'O') return LEGACY_PATH_COST;
  if (dynamicState.downgradedLinks && dynamicState.downgradedLinks.has(k)) return LEGACY_PATH_COST;
  return NORMAL_PATH_COST;
}

// Compute multi-source Dijkstra distance field from all exit tiles.
export function computeExitDistanceField(map, dynamicState = {}) {
  const w = map.width;
  const h = map.height;
  const dist = new Float32Array(w * h);
  dist.fill(Infinity);
  const exitOwner = new Int8Array(w * h); // index into map.exits
  exitOwner.fill(-1);
  const nextX = new Int16Array(w * h);
  const nextY = new Int16Array(w * h);
  nextX.fill(-1);
  nextY.fill(-1);

  const pq = [];
  map.exits.forEach((ex, idx) => {
    const i = ex.y * w + ex.x;
    dist[i] = 0;
    exitOwner[i] = idx;
    pq.push({ x: ex.x, y: ex.y, d: 0 });
  });

  // Tie-break deterministically with slight directional priority
  while (pq.length > 0) {
    let bestIdx = 0;
    for (let i = 1; i < pq.length; i++) {
      if (pq[i].d < pq[bestIdx].d) bestIdx = i;
    }
    const cur = pq.splice(bestIdx, 1)[0];
    const ci = cur.y * w + cur.x;
    if (cur.d > dist[ci] + 1e-6) continue;

    for (const dir of DIRS) {
      const nx = cur.x + dir.dx;
      const ny = cur.y + dir.dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const ch = map.grid[ny][nx];
      if (!isWalkableTerrain(ch)) continue;
      const ni = ny * w + nx;
      // Moving FROM (nx,ny) TO (cur.x,cur.y) uses entry cost of (cur.x,cur.y)?
      // Using cost of the tile being traversed makes exit cost symmetric and clear.
      const stepCost = getTileCost(map, cur.x, cur.y, dynamicState);
      if (!Number.isFinite(stepCost)) continue;
      // Make sure (nx, ny) itself is not blocked (unless it's just to query from inside a blocked tile)
      const selfCost = getTileCost(map, nx, ny, dynamicState);
      if (!Number.isFinite(selfCost)) continue;

      const nd = cur.d + 0.5 * (stepCost + selfCost);
      if (nd < dist[ni] - 1e-6) {
        dist[ni] = nd;
        nextX[ni] = cur.x;
        nextY[ni] = cur.y;
        exitOwner[ni] = exitOwner[ci];
        pq.push({ x: nx, y: ny, d: nd });
      }
    }
  }

  return { width: w, height: h, dist, nextX, nextY, exitOwner };
}

// Compute single shortest path from (sx, sy) to ANY exit using A*/Dijkstra directly.
export function findPathFrom(map, sx, sy, dynamicState = {}) {
  const w = map.width;
  const h = map.height;
  const exitsSet = new Set(map.exits.map((e) => keyOf(e.x, e.y)));
  const startKey = keyOf(sx, sy);

  // Even if start tile is blocked (rare edge case when tower/blackhole spawns on tile), allow escaping out
  const dist = new Map();
  const prev = new Map();
  const pq = [{ x: sx, y: sy, d: 0 }];
  dist.set(startKey, 0);

  let found = null;
  while (pq.length > 0) {
    let bestIdx = 0;
    for (let i = 1; i < pq.length; i++) {
      if (pq[i].d < pq[bestIdx].d) bestIdx = i;
    }
    const cur = pq.splice(bestIdx, 1)[0];
    const ck = keyOf(cur.x, cur.y);
    if (cur.d > (dist.get(ck) ?? Infinity) + 1e-6) continue;
    if (exitsSet.has(ck)) {
      found = cur;
      break;
    }
    const curCostRaw = getTileCost(map, cur.x, cur.y, dynamicState);
    const curCost = Number.isFinite(curCostRaw) ? curCostRaw : (ck === startKey ? 1.0 : Infinity);
    if (!Number.isFinite(curCost)) continue;

    for (const dir of DIRS) {
      const nx = cur.x + dir.dx;
      const ny = cur.y + dir.dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const nCost = getTileCost(map, nx, ny, dynamicState);
      if (!Number.isFinite(nCost)) continue;
      const nk = keyOf(nx, ny);
      const nd = cur.d + 0.5 * (curCost + nCost);
      if (nd < (dist.get(nk) ?? Infinity) - 1e-6) {
        dist.set(nk, nd);
        prev.set(nk, ck);
        pq.push({ x: nx, y: ny, d: nd });
      }
    }
  }

  if (!found) return null;
  const path = [];
  let k = keyOf(found.x, found.y);
  while (k) {
    const [x, y] = k.split(',').map(Number);
    path.push({ x, y });
    k = prev.get(k);
  }
  path.reverse();
  const exitIdx = map.exits.findIndex((e) => e.x === found.x && e.y === found.y);
  return { path, cost: dist.get(keyOf(found.x, found.y)), exitIdx, exitId: map.exits[exitIdx]?.id ?? 'E' };
}

export function findPathToTarget(map, sx, sy, tx, ty, dynamicState = {}, allowStartBlocked = true) {
  const w = map.width;
  const h = map.height;
  const startKey = keyOf(sx, sy);
  const targetKey = keyOf(tx, ty);
  if (startKey === targetKey) return [{ x: sx, y: sy }];

  const dist = new Map([[startKey, 0]]);
  const prev = new Map();
  const pq = [{ x: sx, y: sy, d: 0 }];

  while (pq.length > 0) {
    let bestIdx = 0;
    for (let i = 1; i < pq.length; i++) {
      if (pq[i].d < pq[bestIdx].d) bestIdx = i;
    }
    const cur = pq.splice(bestIdx, 1)[0];
    const ck = keyOf(cur.x, cur.y);
    if (cur.d > (dist.get(ck) ?? Infinity) + 1e-6) continue;
    if (ck === targetKey) {
      const path = [];
      let k = targetKey;
      while (k) {
        const [x, y] = k.split(',').map(Number);
        path.push({ x, y });
        k = prev.get(k);
      }
      return path.reverse();
    }
    const curCostRaw = getTileCost(map, cur.x, cur.y, dynamicState);
    const curCost = Number.isFinite(curCostRaw) ? curCostRaw : (allowStartBlocked && ck === startKey ? 1.0 : Infinity);
    if (!Number.isFinite(curCost)) continue;

    for (const dir of DIRS) {
      const nx = cur.x + dir.dx;
      const ny = cur.y + dir.dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const nCost = getTileCost(map, nx, ny, dynamicState);
      if (!Number.isFinite(nCost)) continue;
      const nk = keyOf(nx, ny);
      const nd = cur.d + 0.5 * (curCost + nCost);
      if (nd < (dist.get(nk) ?? Infinity) - 1e-6) {
        dist.set(nk, nd);
        prev.set(nk, ck);
        pq.push({ x: nx, y: ny, d: nd });
      }
    }
  }
  return null;
}

export function computeAllEntryRoutes(map, dynamicState = {}) {
  const routes = {};
  for (const entry of map.entries) {
    routes[entry.id] = findPathFrom(map, entry.x, entry.y, dynamicState);
  }
  return routes;
}

// Validate that blocking extraBlockedTiles (node isolation / blackhole / lock segment) does NOT seal any entry or living ground enemy.
export function validateConnectivity(map, dynamicState, extraBlockedKeys = [], groundEnemies = []) {
  const extraBlocked = new Set(dynamicState.extraBlocked || []);
  for (const k of extraBlockedKeys) extraBlocked.add(k);
  const testState = { ...dynamicState, extraBlocked };

  const blockedEntries = [];
  const routes = {};
  for (const entry of map.entries) {
    if (extraBlocked.has(keyOf(entry.x, entry.y))) {
      blockedEntries.push({ id: entry.id, name: entry.name, x: entry.x, y: entry.y });
      continue;
    }
    const r = findPathFrom(map, entry.x, entry.y, testState);
    if (!r) {
      blockedEntries.push({ id: entry.id, name: entry.name, x: entry.x, y: entry.y });
    } else {
      routes[entry.id] = r;
    }
  }

  const blockedEnemies = [];
  for (const e of groundEnemies) {
    if (e.dead || e.flying) continue;
    const gx = Math.round(e.gx);
    const gy = Math.round(e.gy);
    const k = keyOf(gx, gy);
    if (extraBlocked.has(k)) {
      blockedEnemies.push({ id: e.id, name: e.name, x: gx, y: gy });
      continue;
    }
    const r = findPathFrom(map, gx, gy, testState);
    if (!r) {
      blockedEnemies.push({ id: e.id, name: e.name, x: gx, y: gy });
    }
  }

  return {
    ok: blockedEntries.length === 0 && blockedEnemies.length === 0,
    blockedEntries,
    blockedEnemies,
    routes,
  };
}

export function routesEqual(a, b) {
  if (!a && !b) return true;
  if (!a || !b) return false;
  if (a.path.length !== b.path.length) return false;
  for (let i = 0; i < a.path.length; i++) {
    if (a.path[i].x !== b.path[i].x || a.path[i].y !== b.path[i].y) return false;
  }
  return true;
}

export function pathDivergenceCount(a, b) {
  if (!a || !b) return 999;
  const setA = new Set(a.path.map((p) => keyOf(p.x, p.y)));
  const setB = new Set(b.path.map((p) => keyOf(p.x, p.y)));
  let diff = 0;
  for (const k of setA) if (!setB.has(k)) diff++;
  for (const k of setB) if (!setA.has(k)) diff++;
  return diff;
}

export function getAdjacentWalkableTiles(map, x, y, dynamicState = {}) {
  const res = [];
  for (const d of DIRS) {
    const nx = x + d.dx;
    const ny = y + d.dy;
    if (nx < 0 || ny < 0 || nx >= map.width || ny >= map.height) continue;
    if (Number.isFinite(getTileCost(map, nx, ny, dynamicState))) {
      res.push({ x: nx, y: ny });
    }
  }
  return res;
}
