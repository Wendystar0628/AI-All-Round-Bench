// 一次推演：从某一手往下，黑白交替挑几路。不是引擎算出来的，只示意「挑几条往下看」。
import { rng } from '../draw.js';
import { END, RECORD, near, put } from './rules.js';

const col = (p) => p % 19, row = (p) => Math.floor(p / 19), gap = (p, q) => Math.hypot(col(p) - col(q), row(p) - row(q));
export const LEVELS = 4;

/** 返回 { nodes, leaves }。node：{ p, level, color, up, main }，leaf 另有 value，黑棋占的比例 */
export function read(grid, n, pick = RECORD[n]) {
  const rand = rng(n * 397 + (pick ?? 5) * 31 + 11), me = n % 2 ? 'w' : 'b', foe = me === 'b' ? 'w' : 'b', nodes = [], next = RECORD[n];
  const add = (p, up, main = false) => (nodes.push({ p, up, main, level: up ? up.level + 1 : 1, color: up ? (up.color === 'b' ? 'w' : 'b') : me, kids: 0 }), up && up.kids++, nodes.at(-1));
  // 离得近、周围有棋的空点最像下一手
  const reply = (board, from, color, away = [], reach = 4.6) => {
    let best = null, top = -9;
    for (let p = 0; p < 361; p++) {
      const d = gap(p, from);
      if (board[p] || d < 1 || d > reach || away.some((q) => gap(p, q) < 3)) continue;
      const edge = Math.min(col(p), row(p), 18 - col(p), 18 - row(p)), touch = near(p).filter((q) => board[q]).length;
      const v = rand() * 2 - Math.abs(d - 2.6) * 0.5 - (edge < 2 ? 1.2 : 0) + (touch === 1 || touch === 2 ? 0.7 : 0);
      if (v > top && put(board, p, color)) (top = v), (best = p);
    }
    return best;
  };
  const line = (board, up, count, main, fixed = []) => {
    let at = up, now = board;
    for (let i = 0; i < count; i++) {
      const color = at.color === 'b' ? 'w' : 'b';
      const p = fixed[i] != null && !now[fixed[i]] ? fixed[i] : reply(now, at.p, color);
      if (p == null) break;
      now = put(now, p, color) ?? now;
      at = add(p, at, main);
    }
    return at;
  };
  if (pick == null || grid[pick]) return { nodes, leaves: [] };
  const root = add(pick, null, true), first = put(grid, pick, me);
  if (!first) return { nodes: [], leaves: [] };
  const book = pick === next ? RECORD.slice(n + 1, Math.min(END, n + LEVELS)) : [];
  line(first, root, LEVELS - 1, true, book);
  const second = nodes.find((q) => q.level === 2);
  if (second) {
    const other = reply(first, pick, foe, [second.p], 5.5);
    if (other != null) line(put(first, other, foe), add(other, root), 1, false);
    const third = nodes.find((q) => q.level === 3 && q.main);
    if (third) { const b = put(first, second.p, foe), p = reply(b, second.p, me, [third.p], 5.5); if (p != null) add(p, second); }
  }
  // 另外两个候选落点
  const taken = [pick];
  for (let i = 0; i < 2; i++) {
    let p = i || next == null || gap(next, pick) < 4 ? null : next;
    for (let k = 0; k < 40 && p == null; k++) { const q = Math.floor(rand() * 361), e = Math.min(col(q), row(q), 18 - col(q), 18 - row(q)); if (!grid[q] && e > 1 && taken.every((o) => gap(o, q) > 5) && put(grid, q, me)) p = q; }
    if (p == null) continue;
    taken.push(p);
    const a = add(p, null);
    line(put(grid, p, me), a, 1 + (i === 0), false);
  }
  const leaves = nodes.filter((q) => !q.kids), low = Math.min(col(pick), row(pick), 18 - col(pick), 18 - row(pick));
  for (const q of leaves) {
    const v = q.main ? (pick === next ? 0.68 : low < 1 ? 0.24 : low < 2 ? 0.36 : Math.max(0.36, 0.6 - gap(pick, next ?? pick) * 0.014)) : 0.3 + rand() * 0.26;
    q.value = me === 'b' ? v : 1 - v;
  }
  return { nodes, leaves };
}
