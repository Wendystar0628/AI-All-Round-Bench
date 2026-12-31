// 围棋规则和一局公开棋谱，黑先，黑中盘胜。交叉点编号 p = 行 × 19 + 列，左上角是 0，坐标跳过 I，左下角是 A1
const COLS = 'ABCDEFGHJKLMNOPQRST';
export const RECORD = 'R4 Q16 C3 C16 E17 P3 Q6 D14 O17 R14 Q17 R17 R18 P17 Q18 P16 P18 S17 O16 N18 M17 M18 R16 S16 K17 N17 Q15 P15 M16 L4 J3 F4 D6 J5 C12 C8 E12 C13 B13 B14 F6 E7 E6 E9 L3 M3 M4 K3 L2 K4 K2 N3 J4 H5 G4 D3 G5 C4 M5 L6 M6 L7 D4 H4 H3 G3 G2 F3 H6 K5 F2 D5 C5 E4 B4 N16 O15 P14 M7 M15 L8 K8 G8 L9 M8 K9 N10 G10 Q3 Q2 R2 Q5 R5 P6 P4 O4 Q7 P7 O5 B5 D4 P5 Q4 C4 C6 O8 M9 N5 Q8 O10 O11 P9 O14 N11 M11 N12 P13 Q14 L11 J10 M13 O12 P11 P12 Q10 Q12 Q9 B3 D4 K13 L13 C4 K6 J6 D4 F5 C4 G6 L15 N15 K14 K18 J17 J18 E2 H17 C17 B17 D16 C18 C15 D17 C14 D13 B15'.split(' ').map((s) => (19 - s.slice(1)) * 19 + COLS.indexOf(s[0]));
export const END = RECORD.length;
export const near = (p) => [p % 19 ? p - 1 : -1, p % 19 < 18 ? p + 1 : -1, p - 19, p + 19].filter((q) => q >= 0 && q < 361);

// 一块棋和它的气
function group(grid, p) {
  const seen = new Set([p]), stack = [p], free = new Set();
  while (stack.length) for (const q of near(stack.pop())) if (!grid[q]) free.add(q);
    else if (grid[q] === grid[p] && !seen.has(q)) (seen.add(q), stack.push(q));
  return { points: seen, free: free.size };
}
/** 落一子，返回新盘面；自己没有气的点不能下，返回 null */
export function put(grid, p, color) {
  if (grid[p]) return null;
  const next = [...grid];
  next[p] = color;
  for (const q of near(p)) if (next[q] && next[q] !== color) {
    const g = group(next, q);
    if (!g.free) for (const x of g.points) next[x] = '';
  }
  return group(next, p).free ? next : null;
}
/** 下完 n 手的盘面 */
export const boards = RECORD.reduce((list, p, i) => (list.push(put(list[i], p, i % 2 ? 'w' : 'b')), list), [Array(361).fill('')]);
