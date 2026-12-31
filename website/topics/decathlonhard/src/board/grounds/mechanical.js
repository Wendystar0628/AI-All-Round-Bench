// 变速器：工程图里的齿轮副。大齿轮出画，小齿轮和它啮合，左下角另有一只，各按齿数比慢慢转。中心线用长短线
const M = 17.5, TAU = Math.PI * 2, DEG = 180 / Math.PI;      // 模数，像素

// 齿廓：齿顶窄、齿根宽，两侧略鼓。齿 0 的中线在 0 度
function gear(n) {
  const r = n * M / 2, top = r + M * .95, root = r - M * 1.15, p = TAU / n, at = (q, a) => `${(q * Math.cos(a)).toFixed(1)} ${(q * Math.sin(a)).toFixed(1)}`;
  let d = '';
  for (let i = 0; i < n; i++) { const a = i * p; d += (i ? 'L' : 'M') + [[root, -.33], [r, -.245], [top, -.12], [top, .12], [r, .245], [root, .33]].map(([q, k]) => at(q, a + k * p)).join('L'); }
  return d + 'Z';
}

export default (kit, layer, { c }) => {
  const ring = (r, color, w, more = '') => `<circle r="${r}" fill="none" stroke="${color}" stroke-width="${w}" ${more}/>`, AXIS = 'stroke-dasharray="26 6 5 6"';
  // 一只齿轮：齿廓、轮缘、减重孔、轮毂、键槽
  const wheel = (n, holes, hub, fill = 'none') => {
    const r = n * M / 2, rim = r - M * 3.1, mid = (rim + hub * 1.45) / 2, hole = (rim - hub * 1.45) * .33;
    return `<path d="${gear(n)}" fill="${fill}" stroke="${c.main}" stroke-width="1.6" stroke-linejoin="round"/>` + ring(rim, c.line, 1) + ring(hub * 1.45, c.line, 1) + `<circle r="${hub}" fill="none" stroke="${c.main}" stroke-width="1.6"/>`
      + Array.from({ length: holes }, (_, i) => `<circle cx="${mid * Math.cos(i * TAU / holes)}" cy="${mid * Math.sin(i * TAU / holes)}" r="${hole}" fill="none" stroke="${c.line}"/>`).join('')
      + `<path d="M${-hub * .24} ${-hub}V${-hub * 1.24}H${hub * .24}V${-hub}" fill="none" stroke="${c.main}" stroke-width="1.6"/>`;
  };
  // 大齿轮、和它啮合的两只。a 是从大齿轮看过去的方向
  const A = { n: 52, x: 1700, y: 210 }, mesh = (n, a) => { const d = (A.n + n) * M / 2; return { n, a, x: A.x + d * Math.cos(a), y: A.y + d * Math.sin(a) }; };
  const list = [{ ...A, holes: 6, hub: 82 }, { ...mesh(24, 1.36), holes: 5, hub: 40 }, { ...mesh(18, 2.42), holes: 0, hub: 40, fill: c.face }, { n: 40, x: 40, y: 1120, holes: 6, hub: 66, own: 1 }];
  const cross = ({ x, y, n }) => { const r = n * M / 2 + 58; return `M${x - r} ${y}H${x + r}M${x} ${y - r}V${y + r}`; };
  const node = kit.layer(layer, list.map(w => `<g transform="translate(${w.x},${w.y})">${kit.g('wheel', wheel(w.n, w.holes, w.hub, w.fill))}${ring(w.n * M / 2, c.accent, 1.2, AXIS)}</g>`).join('')
    + `<path d="${list.map(cross).join('')}M${A.x} ${A.y}L${list[1].x} ${list[1].y}M${A.x} ${A.y}L${list[2].x} ${list[2].y}" stroke="${c.line}" ${AXIS}/>` + list.map(w => `<circle cx="${w.x}" cy="${w.y}" r="4" fill="${c.dot}"/>`).join(''));
  const wheels = node.$$('wheel');
  return {
    render(at) {
      const phi = at * .9 / DEG;
      list.forEach(({ n, a, own }, i) => {
        // 啮合：两轮的齿和齿槽在连心线上对准
        const turn = own ? -phi * 1.2 : a === undefined ? phi : a + Math.PI - Math.PI / n + (a - phi) * A.n / n;
        wheels[i].setAttribute('transform', `rotate(${(turn * DEG).toFixed(3)})`);
      });
    },
  };
};
