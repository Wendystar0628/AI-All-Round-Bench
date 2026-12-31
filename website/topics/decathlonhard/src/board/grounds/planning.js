// 推箱子：仓库的平面图，墙画成细双线，像建筑图纸。一间大仓从右下角铺上来，左上角露出另一间的一角。
// 一条推动路线的虚线慢慢往前流，一只箱子沿着它来回挪
const S = 84, ROOMS = [
  // 左上角的横纵坐标，点是地面，其余是墙或室外
  { x: 948, y: 330, map: ['          ...', '        .....', '        .#...', '     ......#.', '     ..#.....', '   .....##...', '   ..#.......', ' .......#....', ' ...##.......', ' ......#..#..'] },
  { x: -140, y: -128, map: ['.......', '....#', '...', '..'] },
];
const ROUTE = [[2, 7], [6, 7], [6, 3], [10, 3], [10, 0]], CRATES = [[4, 5], [9, 7], [12, 4]], GOALS = [[10, 0], [11, 8], [8, 4]], TINT = [[8, 1], [11, 6], [2, 8]];

export default (kit, layer, { c }) => {
  const at = ([i, j], r = ROOMS[0]) => [r.x + (i + .5) * S, r.y + (j + .5) * S], P = q => at(q).join(' ');
  let wall = '', dots = '';
  for (const r of ROOMS) r.map.forEach((row, j) => [...row].forEach((ch, i) => {
    if (ch !== '.') return;
    const x = r.x + i * S, y = r.y + j * S, open = (a, b) => r.map[b]?.[a] === '.', [cx, cy] = at([i, j], r);
    if (!open(i, j - 1)) wall += `M${x} ${y}h${S}`;
    if (!open(i, j + 1)) wall += `M${x} ${y + S}h${S}`;
    if (!open(i - 1, j)) wall += `M${x} ${y}v${S}`;
    if (!open(i + 1, j)) wall += `M${x + S} ${y}v${S}`;
    dots += `M${cx} ${cy}h.01`;
  }));
  const crate = `<path d="M-22 -22H22V22H-22ZM-22 -22L22 22M22 -22L-22 22" fill="none" stroke="${c.line}" stroke-width="1.6" stroke-linejoin="round"/>`;
  const node = kit.layer(layer, TINT.map(q => { const [x, y] = at(q); return `<rect x="${x - S / 2}" y="${y - S / 2}" width="${S}" height="${S}" fill="${c.face}"/>`; }).join('')
    + `<path d="${dots}" stroke="${c.line}" stroke-width="3" stroke-linecap="round"/><path d="${wall}" stroke="${c.main}" stroke-width="17" stroke-linecap="square"/><path d="${wall}" stroke="${c.base}" stroke-width="14.4" stroke-linecap="square"/>`
    + `<path data-n="route" d="M${ROUTE.map(P).join('L')}" fill="none" stroke="${c.accent}" stroke-width="1.6" stroke-dasharray="12 12"/>`
    + GOALS.map(q => `<circle transform="translate(${P(q)})" r="13" fill="none" stroke="${c.line}" stroke-width="1.6"/>`).join('') + CRATES.map(q => `<g transform="translate(${P(q)})">${crate}</g>`).join('') + kit.g('crate', `<rect x="-22" y="-22" width="44" height="44" fill="${c.face}"/>` + crate));
  const route = node.$('route'), move = node.$('crate'), [from, to] = [at([6, 6]), at([6, 4])];
  return {
    render(t) {
      route.setAttribute('stroke-dashoffset', (-8 * t).toFixed(2));
      // 推一格停一会儿，推两格再退回来，一轮 24 秒
      const u = t % 24, step = a => { const q = Math.min(1, Math.max(0, (u - a) / 2.4)); return q * q * (3 - 2 * q); }, k = (step(2) + step(7) - step(14) - step(19)) / 2;
      move.setAttribute('transform', `translate(${from[0] + (to[0] - from[0]) * k},${from[1] + (to[1] - from[1]) * k})`);
    },
  };
};
