// 底层系统性能优化：调用栈火焰图。一格是一次函数调用，下层是调用者，上层是被调用者，沿时间轴缓慢左移。左上角倒挂着另一段
import { rng } from './kit.js';
import { CORNER, fade, wave } from './kit.js';

const PERIOD = 2400, H = 46, BASE = 1040;
export default (kit, layer, { c }) => {
  const rand = rng(31), calls = [];
  const call = (x, w, d, k) => {
    calls.push({ d, k, solid: rand() < .3, box: `x="${x.toFixed(1)}" y="${BASE - (d + 1) * H}" width="${(w - 6).toFixed(1)}" height="${H - 7}"` });
    // 大部分时间花在一个主要的被调用者里，其余是短调用
    let left = x + w * .04 * rand(); const end = x + w;
    for (let i = 0; i < 3 && end - left > 64; i++) { const part = Math.min(end - left, i ? w * (.1 + .3 * rand()) : w * (.66 + .26 * rand())); if (part > 64 && d < 9) call(left, part, d + 1, (k + i) % 4); left += part + (i ? 14 : 5) + rand() * w * .05; }
  };
  for (let x = 0, k = 0; x < PERIOD; k++) { const rest = PERIOD - x, w = rest < 900 ? rest : 520 + rand() * 360; call(x, w, 0, k % 4); x += w; }
  const twice = s => `<g data-n="run">${s}<g transform="translate(${PERIOD},0)">${s}</g></g>`;
  const tile = [0, 1, 2, 3].map(k => `<g data-n="part${k}" fill="none">${calls.filter(e => e.k === k).map(e => `<rect ${e.box} stroke="${c.main}" stroke-width="1.6"/>`).join('')}</g>`).join('');
  const faces = fade(kit.layer(layer, twice(`<g fill="${c.face}">${calls.filter(e => e.solid).map(e => `<rect ${e.box}/>`).join('')}</g>`)), CORNER);
  const main = fade(kit.layer(layer, twice(tile)), 'linear-gradient(90deg,rgba(0,0,0,.6) 20%,#000 70%)');
  const top = fade(kit.layer(layer, `<g transform="translate(-300,${BASE - 24 - 4 * H}) scale(1,-1)">${twice(tile)}</g>`), 'radial-gradient(ellipse 470px 190px at 60px 60px,#000 30%,transparent)');
  const runs = [faces, main, top].flatMap(n => n.$$('run')), parts = [0, 1, 2, 3].map(k => [...main.$$('part' + k), ...top.$$('part' + k)]);
  return { render(at) { for (const n of runs) n.setAttribute('transform', `translate(${(-(at * 9) % PERIOD).toFixed(2)},0)`); parts.forEach((l, k) => l.forEach(g => { g.style.opacity = .75 + .25 * wave(at, 11, k / 4); })); } };
};
