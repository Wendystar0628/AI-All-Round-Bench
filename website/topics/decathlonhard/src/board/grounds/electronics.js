// 驱动板：电路板走线。右缘是半只出画的芯片，走线从它的引脚沿页边走，转 45 度弯，在右下角落进一排过孔；左下角和上沿各有一小束。几段亮线沿走线慢慢移动
const P = 26;                                                  // 线距

// 折线往左平移 d，转角按角平分线接上，平移后线距不变
function offset(pts, d) {
  const dir = pts.slice(1).map((q, i) => { const x = q[0] - pts[i][0], y = q[1] - pts[i][1], l = Math.hypot(x, y); return [x / l, y / l]; });
  return pts.map(([x, y], i) => {
    const a = dir[Math.max(0, i - 1)], b = dir[Math.min(dir.length - 1, i)], nx = a[1] + b[1], ny = -a[0] - b[0], k = 2 / (nx * nx + ny * ny) * d;
    return [x + nx * k, y + ny * k];
  });
}
// 一排走线：n 根，路线相同，依次错开线距。cut 是每根末端比前一根多缩短多少，写了就在末端落过孔
const BUS = [
  // 芯片下边和上边的引脚
  { n: 8, path: [[1877, 478], [1877, 590], [1687, 780], [1687, 872]], cut: 22 },
  { n: 8, path: [[2059, 182], [2059, -100]] },
  { n: 4, path: [[-100, 700], [-20, 700], [100, 820], [100, 878]], cut: 22 },
  { n: 3, path: [[760, -100], [760, 20], [816, 76], [1080, 76]], cut: 64 },
];

export default (kit, layer, { c }) => {
  const nets = [], via = (x, y) => `<circle cx="${x}" cy="${y}" r="8" fill="${c.base}" stroke="${c.main}" stroke-width="1.6"/><circle cx="${x}" cy="${y}" r="2.5" fill="${c.main}"/>`;
  let vias = '';
  for (const { n, path, cut } of BUS) for (let i = 0; i < n; i++) {
    const p = offset(path, i * P);
    if (cut !== undefined) {
      const [a, b] = p.slice(-2), l = Math.hypot(b[0] - a[0], b[1] - a[1]), s = i * cut;
      p[p.length - 1] = [b[0] - (b[0] - a[0]) / l * s, b[1] - (b[1] - a[1]) / l * s];
      vias += via(...p.at(-1).map(Math.round));
    }
    nets.push({ d: 'M' + p.map(q => q.map(v => v.toFixed(1)).join(' ')).join('L'), length: p.slice(1).reduce((s, q, k) => s + Math.hypot(q[0] - p[k][0], q[1] - p[k][1]), 0), hot: i % 3 === 1 });
  }
  // 芯片：方形封装，四边各八只引脚，中间是散热焊盘
  const Q = { x: 1968, y: 330, s: 236 }, pins = Array.from({ length: 8 }, (_, i) => -91 + i * P).flatMap(v => [[v - 6, -Q.s / 2 - 30, 12, 30], [v - 6, Q.s / 2, 12, 30], [-Q.s / 2 - 30, v - 6, 30, 12], [Q.s / 2, v - 6, 30, 12]]);
  const chip = `<g transform="translate(${Q.x},${Q.y})">` + pins.map(([x, y, w, h]) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c.base}" stroke="${c.line}"/>`).join('')
    + `<rect x="${-Q.s / 2}" y="${-Q.s / 2}" width="${Q.s}" height="${Q.s}" rx="6" fill="${c.face}" stroke="${c.main}" stroke-width="1.6"/><rect x="-62" y="-62" width="124" height="124" fill="${c.small}" stroke="${c.line}"/><circle cx="-94" cy="-94" r="5" fill="${c.dot}"/></g>`;
  const node = kit.layer(layer, `<path d="${nets.map(n => n.d).join('')}" fill="none" stroke="${c.main}" stroke-width="1.6" stroke-linejoin="round"/>` + chip + vias
    + nets.filter(n => n.hot).map(n => `<path data-n="pulse" d="${n.d}" fill="none" stroke="${c.accent}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="86 ${Math.ceil(n.length + 86)}"/>`).join(''));
  const pulses = node.$$('pulse'), hot = nets.filter(n => n.hot);
  return { render(at) { pulses.forEach((n, i) => { const L = Math.ceil(hot[i].length + 86) + 86; n.setAttribute('stroke-dashoffset', (86 - (16 * at + i * 211) % L).toFixed(2)); }); } };
};
