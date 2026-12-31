// 博弈智能：放大的棋盘，右下露出一角，左上露出对角。交叉点上的方框大小是该点归属的确定程度，随局面判断缓慢变化
import { wave } from './kit.js';

const D = 136, X0 = 1150, Y0 = 470, N = 7;
// 局部棋形：[列, 行, 是否衬浅色]，右下这一角的左上顶点为 (0, 0)
const STONES = [[2, 3, 0], [3, 2, 0], [3, 3, 0], [4, 1, 0], [5, 3, 1]], LAST = STONES[3];
export default (kit, layer, { c }) => {
  const x = i => X0 + i * D, y = i => Y0 + i * D, taken = new Set(STONES.map(([a, b]) => a + ',' + b)), points = [];
  let s = '';
  for (let i = 0; i <= N; i++) s += kit.line(x(i), Y0, x(i), y(N), i ? c.line : c.main, i ? 1 : 1.6) + kit.line(X0, y(i), x(N), y(i), i ? c.line : c.main, i ? 1 : 1.6);
  // 左上的对角，只有三路
  for (let i = 0; i < 3; i++) s += kit.line(322 - i * D, -80, 322 - i * D, 182, i ? c.line : c.main, i ? 1 : 1.6) + kit.line(-80, 182 - i * D, 322, 182 - i * D, i ? c.line : c.main, i ? 1 : 1.6);
  for (let a = 0; a < N; a++) for (let b = 0; b < 5; b++) if (!taken.has(a + ',' + b)) points.push([a, b]);
  s += points.map(([a, b]) => `<rect data-n="own" x="-30" y="-30" width="60" height="60" fill="${a > 4 && b > 2 ? c.face : c.base}" stroke="${c.main}" stroke-width="1.6" vector-effect="non-scaling-stroke"/>`).join('');
  s += STONES.map(([a, b, on]) => `<circle cx="${x(a)}" cy="${y(b)}" r="61" fill="${on ? c.face : c.base}" stroke="${c.main}" stroke-width="1.6"/>`).join('') + `<circle data-n="last" cx="${x(LAST[0])}" cy="${y(LAST[1])}" r="50" fill="none" stroke="${c.accent}" stroke-width="1.6"/>`;
  const node = kit.layer(layer, s), own = node.$$('own'), ring = node.$('last');
  return {
    render(at) {
      points.forEach(([a, b], i) => {
        // 每枚棋子向周围施加影响，距离越远越弱
        let f = .3 * Math.sin(a * .9 + at * .13) * Math.cos(b * .8 - at * .09);
        for (const [p, q] of STONES) f += .75 / (1 + ((p - a) ** 2 + (q - b) ** 2) * .7);
        own[i].setAttribute('transform', `translate(${x(a)},${y(b)}) scale(${(.1 + .62 * Math.min(1, Math.abs(f))).toFixed(3)})`);
      });
      ring.style.opacity = 1 - .6 * wave(at, 9);
    },
  };
};
