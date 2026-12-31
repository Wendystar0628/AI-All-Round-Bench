// 推箱子的规则和判断：能不能走、还有没有解。地图是画给介绍用的小局面，不是正式关卡。在 Node 和浏览器里都能用
const MAP = ['...     ', '.$.     ', '@....ooo', '.$.     ', '.$.     ', '...     ']; // . 地面  $ 箱子  @ 人  o 目标点
const find = (test) => MAP.flatMap((r, y) => [...r].flatMap((c, x) => (test(c) ? [[x, y]] : [])));
export const LEVEL = { cells: find((c) => c !== ' '), goals: find((c) => c === 'o'), boxes: find((c) => c === '$'), player: find((c) => c === '@')[0] };

export const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

export function createGame({ cells, goals, boxes, player }) {
  // cells: [[x, y]…] 地面。内部用编号
  const id = new Map(cells.map(([x, y], i) => [`${x},${y}`, i])), at = (x, y) => id.get(`${x},${y}`) ?? -1;
  const next = cells.map(([x, y]) => Object.values(DIRS).map(([dx, dy]) => at(x + dx, y + dy)));
  const goal = new Set(goals.map(([x, y]) => at(x, y)));
  const start = { boxes: boxes.map(([x, y]) => at(x, y)), player: at(...player) };

  /** 人不推箱子能走到的地方 */
  const reach = (from, block) => {
    const seen = new Set([from]), list = [from];
    for (const c of list) for (const n of next[c]) if (n >= 0 && !block.has(n) && !seen.has(n)) seen.add(n), list.push(n);
    return seen;
  };
  const key = (boxes, man) => `${[...boxes].sort((a, b) => a - b).join()}|${Math.min(...reach(man, new Set(boxes)))}`;

  // 从全部归位的局面倒着拉，能到的局面都有解，记下还差几推
  const left = new Map();
  (function solve() {
    let ring = [];
    const g = [...goal];
    for (let c = 0; c < cells.length; c++) {
      if (goal.has(c)) continue;
      const k = key(g, c);
      if (!left.has(k)) left.set(k, 0), ring.push([g, c]);
    }
    for (let d = 1; ring.length; d++) {
      const out = [];
      for (const [bs, man] of ring) {
        const block = new Set(bs), can = reach(man, block);
        bs.forEach((b, i) => next[b].forEach((_, dir) => {
          const p = next[b][dir], q = p >= 0 ? next[p][dir] : -1; // 人站在 p，退到 q，箱子跟到 p
          if (p < 0 || q < 0 || block.has(p) || block.has(q) || !can.has(p)) return;
          const n = bs.with(i, p), k = key(n, q);
          if (!left.has(k)) left.set(k, d), out.push([n, q]);
        }));
      }
      ring = out;
    }
  })();
  // 单独一只箱子推到哪里就再也到不了目标点
  const dead = new Set(cells.keys());
  (function single() {
    const list = [...goal];
    for (const c of list) {
      if (!dead.delete(c)) continue;
      next[c].forEach((p, dir) => p >= 0 && next[p][dir] >= 0 && dead.has(p) && list.push(p));
    }
  })();

  return {
    cells, goal, start, at, next, dead,
    reach,
    /** 走一步。返回新局面，走不动返回 null */
    step(st, dir) {
      const d = Object.keys(DIRS).indexOf(dir), to = next[st.player][d];
      if (to < 0) return null;
      const i = st.boxes.indexOf(to);
      if (i < 0) return { boxes: st.boxes, player: to, dir };
      const far = next[to][d];
      if (far < 0 || st.boxes.includes(far)) return null;
      return { boxes: st.boxes.with(i, far), player: to, dir, pushed: i };
    },
    /** 还差几推能全部归位，无解返回 -1 */
    left: (st) => left.get(key(st.boxes, st.player)) ?? -1,
    won: (st) => st.boxes.every((b) => goal.has(b)),
    /** 走到 to 的方向，走不到返回 null */
    path(st, to) {
      const block = new Set(st.boxes), from = new Map([[st.player, null]]), list = [st.player];
      for (const c of list) next[c].forEach((n, d) => n >= 0 && !block.has(n) && !from.has(n) && (from.set(n, [c, d]), list.push(n)));
      if (!from.has(to)) return null;
      const out = [];
      for (let c = to; from.get(c); c = from.get(c)[0]) out.unshift(Object.keys(DIRS)[from.get(c)[1]]);
      return out;
    },
  };
}
