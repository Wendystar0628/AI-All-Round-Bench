// 三维不规则排样：右下堆起一堆互相嵌合的多面体，左上角悬着几块。每块各自轻轻转动、挪近又退开，像在找更紧的位置
import { rng } from './kit.js';

// 点集的泰森多边形，每格就是一块。用半平面逐条裁
function cells(points, box) {
  return points.map(([px, py]) => {
    let poly = box;
    for (const [qx, qy] of points) {
      if (qx === px && qy === py) continue;
      const mx = (px + qx) / 2, my = (py + qy) / 2, nx = qx - px, ny = qy - py, side = ([x, y]) => (x - mx) * nx + (y - my) * ny, next = [];
      poly.forEach((p, i) => {
        const q = poly[(i + 1) % poly.length], a = side(p), b = side(q);
        if (a <= 0) next.push(p);
        if (a * b < 0) next.push([p[0] + (q[0] - p[0]) * a / (a - b), p[1] + (q[1] - p[1]) * a / (a - b)]);
      });
      poly = next;
    }
    return poly;
  });
}

export default (kit, layer, { c }) => {
  const r = rng(26), S = 124, points = [];
  for (let j = 0; j < 13; j++) for (let i = 0; i < 20; i++) points.push([-160 + (i + (j % 2) / 2 + (r() - .5) * .72) * S, -160 + (j + (r() - .5) * .72) * S * .9]);
  const all = cells(points, [[-300, -300], [2300, -300], [2300, 1400], [-300, 1400]]);
  // 堆的上沿从左下往右上升，左上角留几块
  const kept = points.map((p, i) => ({ p, poly: all[i] })).filter(({ p: [x, y] }) => y > 1190 - Math.max(0, x - 700) * .72 + 46 * Math.sin(x / 130) || x + y * 1.7 < 330);
  const piece = ({ p: [x, y], poly }, i) => {
    // 缩进一点留缝，内侧再画一个小面，连上棱线，就成了多面体
    const rim = poly.map(([a, b]) => [(a - x) * .93, (b - y) * .93]), tilt = [(r() - .5) * 22, (r() - .5) * 22], face = rim.filter((_, k) => rim.length < 6 || k % 2 === i % 2).map(([a, b]) => [a * .46 + tilt[0], b * .46 + tilt[1]]);
    const d = q => 'M' + q.map(v => v.map(n => n.toFixed(1)).join(' ')).join('L') + 'Z', near = f => rim.reduce((m, v) => Math.hypot(v[0] - f[0], v[1] - f[1]) < Math.hypot(m[0] - f[0], m[1] - f[1]) ? v : m);
    const kind = r();
    return kit.g('piece', `<path d="${d(rim)}" fill="${kind < .3 ? c.face : 'none'}" stroke="${c.main}" stroke-width="1.6" stroke-linejoin="round"/><path d="${d(face)}${face.map(f => `M${f.map(n => n.toFixed(1)).join(' ')}L${near(f).map(n => n.toFixed(1)).join(' ')}`).join('')}" fill="${kind < .1 ? c.small : 'none'}" stroke="${c.line}" stroke-width="1" stroke-linejoin="round"/>`);
  };
  const node = kit.layer(layer, kept.map(piece).join('')), pieces = node.$$('piece'), move = kept.map(({ p }) => ({ x: p[0], y: p[1], a: r() * 6.28, b: r() * 6.28, T: 11 + r() * 6 }));
  return {
    render(at) {
      pieces.forEach((n, i) => {
        const m = move[i], w = Math.sin(6.283 * at / m.T + m.a) - Math.sin(m.a), v = Math.sin(6.283 * at / (m.T * 1.3) + m.b) - Math.sin(m.b);
        n.setAttribute('transform', `translate(${(m.x + 3.2 * v).toFixed(2)},${(m.y + 3.2 * w).toFixed(2)}) rotate(${(1.8 * w).toFixed(3)})`);
      });
    },
  };
};
