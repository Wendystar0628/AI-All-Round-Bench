// 算法对抗：双艇竞速的航线图。两条航迹交错绕过一串浮标，沿画面下沿走到右缘再向上；转弯处是一只大浮标的同心圆。两艘艇沿各自的航迹缓慢前进
const A = 46, HALF = 172, X1 = 1480, Y1 = 978, RAD = 388, TAU = Math.PI * 2;      // 航迹摆幅、相邻浮标的间距、转弯起点、下沿、转弯半径
const LEFT = -120, L1 = X1 - LEFT, ARC = RAD * Math.PI / 2, LEN = L1 + ARC + (Y1 - RAD + 160);
// 中线上里程 s 处的位置和方向
const mid = s => {
  if (s < L1) return [LEFT + s, Y1, 0];
  if (s < L1 + ARC) { const a = (s - L1) / RAD; return [X1 + RAD * Math.sin(a), Y1 - RAD + RAD * Math.cos(a), -a]; }
  return [X1 + RAD, Y1 - RAD - (s - L1 - ARC), -Math.PI / 2];
};
const at = (s, side) => { const [x, y, a] = mid(s), d = side * A * Math.sin(Math.PI * s / HALF); return [x - Math.sin(a) * d, y + Math.cos(a) * d]; };
export default (kit, layer, { c }) => {
  const track = side => 'M' + Array.from({ length: Math.ceil(LEN / 12) + 1 }, (_, i) => at(i * 12, side).map(n => n.toFixed(1)).join(' ')).join('L');
  const buoys = Array.from({ length: Math.floor(LEN / HALF) }, (_, i) => mid((i + .5) * HALF)), ring = (x, y, r, w, color) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}" fill="none" stroke="${color}" stroke-width="${w}"/>`;
  const hull = 'M27 0C16 -10 0 -11 -20 -9L-15 0L-20 9C0 11 16 10 27 0Z';
  const node = kit.layer(layer, [92, 128, 230, 266].map((r, i) => ring(X1, Y1 - RAD, r, i % 2 ? 1 : 1.6, i % 2 ? c.line : c.main)).join('') + `<circle cx="${X1}" cy="${Y1 - RAD}" r="248" fill="none" stroke="${c.face}" stroke-width="34"/>`
    + `<path d="${track(1)}" fill="none" stroke="${c.main}" stroke-width="1.6"/><path d="${track(-1)}" fill="none" stroke="${c.accent}" stroke-width="1.6"/>`
    + buoys.map(([x, y]) => ring(x, y, 17, 1.6, c.main) + ring(x, y, 9, 1, c.line)).join('')
    + [c.main, c.accent].map(color => `<path data-n="boat" d="${hull}" fill="${c.base}" stroke="${color}" stroke-width="1.6" stroke-linejoin="round"/>`).join(''));
  const boats = node.$$('boat');
  return {
    render(t) {
      // 两艇相距不到一个浮标，领先的一方来回交换
      boats.forEach((b, i) => {
        const s = (700 + 10 * t + (i ? 1 : -1) * 60 * Math.sin(TAU * t / 40 + .6)) % LEN, side = i ? -1 : 1, [x, y] = at(s, side), [p, q] = at(s + 2, side);
        b.setAttribute('transform', `translate(${x.toFixed(2)},${y.toFixed(2)}) rotate(${(Math.atan2(q - y, p - x) * 360 / TAU).toFixed(2)})`);
      });
    },
  };
};
