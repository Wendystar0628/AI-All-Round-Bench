// 形式化数学：双曲平面的正五边形镶嵌，每个顶点四块相接，边连成完整的测地线。圆盘在右下，左上角另有一个小的，盘内缓慢平移和转动
const CX = 1560, CY = 700, R = 560, TAU = 2 * Math.PI;
// 测地线记两个端点在边界圆上的角度。先取中央五边形的五条边，再逐层反射
const lines = (() => {
  const p = 5, q = 4, key = ([a, b]) => { const f = x => ((Math.round(x * 1e4) % 62832) + 62832) % 62832; return [f(a), f(b)].sort((x, y) => x - y).join(); };
  // 五边形的边对应的半张角 g：cosh(d) = cos(π/q) / sin(π/p)，端点在 ±g
  const g = Math.acos(Math.sqrt(1 - (Math.sin(Math.PI / p) / Math.cos(Math.PI / q)) ** 2)), first = Array.from({ length: p }, (_, i) => [i * TAU / p - g, i * TAU / p + g]);
  // 关于测地线 (m, h) 的反射作用在边界点上：以圆心 1/cos h、半径 tan h 的圆作反演
  const flip = ([a, b], x) => { const m = (a + b) / 2, h = Math.abs(b - a) / 2, c = 1 / Math.cos(h), k = Math.tan(h) ** 2, u = Math.cos(x - m) - c, v = Math.sin(x - m), s = k / (u * u + v * v); return Math.atan2(v * s, c + u * s) + m; };
  const seen = new Map(first.map(l => [key(l), l])); let edge = first;
  for (let n = 0; n < 4; n++) { const next = []; for (const l of edge) for (const f of first) { const e = [flip(f, l[0]), flip(f, l[1])], k = key(e); if (!seen.has(k)) { seen.set(k, e); next.push(e); } } edge = next; }
  return [...seen.values()];
})();
export default (kit, layer, { c }) => {
  const BANDS = 4;
  const disc = `<circle cx="${CX}" cy="${CY}" r="${R}" fill="none" stroke="${c.main}" stroke-width="1.6"/><circle cx="${CX}" cy="${CY}" r="${R + 14}" fill="none" stroke="${c.line}" stroke-width="1"/>` + Array.from({ length: BANDS }, (_, k) => `<path data-n="band" fill="none" stroke="${c.main}" stroke-width="${k > 1 ? 1.6 : 1}" opacity="${[.7, 1, 1, 1][k]}" vector-effect="non-scaling-stroke"/>`).join('');
  const node = kit.layer(layer, disc + `<g transform="translate(70,-30) scale(.5) translate(${-CX},${-CY})">${disc}</g>`), bands = node.$$('band');
  return {
    render(at) {
      // 沿缓慢变化的方向作双曲平移，作用在边界点上仍是边界点
      const r = .3 * Math.sin(at * .045), w = .4 + at * .02, ax = r * Math.cos(w), ay = r * Math.sin(w), spin = at * .012;
      const move = x => { const p = Math.cos(x), q = Math.sin(x), nx = p + ax, ny = q + ay, dx = 1 + ax * p + ay * q, dy = ax * q - ay * p; return Math.atan2(ny * dx - nx * dy, nx * dx + ny * dy) + spin; };
      const out = Array.from({ length: BANDS }, () => '');
      for (const l of lines) {
        const a = move(l[0]), d = ((move(l[1]) - a) % TAU + TAU) % TAU, h = Math.min(d, TAU - d) / 2; if (h < .05) continue;
        const rad = R * Math.tan(h), k = h < .1 ? 0 : h < .2 ? 1 : h < .45 ? 2 : 3, b = a + d;
        out[k] += `M${(CX + R * Math.cos(a)).toFixed(1)} ${(CY + R * Math.sin(a)).toFixed(1)}A${rad.toFixed(1)} ${rad.toFixed(1)} 0 0 ${d < Math.PI ? 0 : 1} ${(CX + R * Math.cos(b)).toFixed(1)} ${(CY + R * Math.sin(b)).toFixed(1)}`;
      }
      bands.forEach((b, k) => b.setAttribute('d', out[k % BANDS]));
    },
  };
};
