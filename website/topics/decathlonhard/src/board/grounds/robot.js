// 机器人运动控制：跑步的连续姿态，相邻两幅相隔二十分之一个步态周期。支撑期脚掌停在地面，连续的肢体线在落脚处聚成扇形
import { fade, wave } from './kit.js';

const K = .56, GAP = 48 * K, CYCLE = 20, W = GAP * CYCLE, GROUND = 1022, UPPER = 208 * K, LOWER = 204 * K, STANCE = .36;      // K 是人像的比例，1 时身高约 690 像素
const mod = x => ((x % 1) + 1) % 1, ease = k => k * k * (3 - 2 * k);
const hip = p => [p * W, GROUND - 372 * K + 12 * K * Math.cos(4 * Math.PI * (p - STANCE / 2))];
// 踝的位置：支撑期不动，摆动期先向后上方抬起，再向前落下
const ankle = p => { const n = Math.floor(p), q = p - n, k = q < STANCE ? 0 : (q - STANCE) / (1 - STANCE); return [(n + STANCE / 2 + ease(k)) * W, GROUND - 26 * K - 176 * K * Math.sin(Math.PI * Math.min(1, k ** .8)) ** 1.4]; };
// 由髋和踝求膝，膝朝前弯
const knee = (h, a) => { const dx = a[0] - h[0], dy = a[1] - h[1], d = Math.min(UPPER + LOWER - 1, Math.hypot(dx, dy)), w = Math.atan2(dy, dx) - Math.acos((UPPER ** 2 + d * d - LOWER ** 2) / (2 * UPPER * d)); return [h[0] + UPPER * Math.cos(w), h[1] + UPPER * Math.sin(w)]; };
const toe = (a, p) => { const q = mod(p), w = q < STANCE ? .06 : .06 + 1.25 * Math.sin(Math.PI * ((q - STANCE) / (1 - STANCE)) ** .7); return [a[0] + 54 * K * Math.cos(w), a[1] + 22 * K * Math.cos(w) + 54 * K * Math.sin(w)]; };
export default (kit, layer, { c }) => {
  const N = v => v.map(n => n.toFixed(1)).join(' '), P = l => 'M' + l.map(N).join('L');
  const limb = (h, p) => { const a = ankle(p); return [h, knee(h, a), a, toe(a, p)]; };
  const figure = i => {
    const p = i / CYCLE, h = hip(p), neck = [h[0] + 40 * K, h[1] - 216 * K], arm = q => { const w = Math.PI / 2 + .95 * Math.cos(2 * Math.PI * q), e = [neck[0] + 118 * K * Math.cos(w), neck[1] + 20 * K + 118 * K * Math.sin(w)]; return [[neck[0], neck[1] + 20 * K], e, [e[0] + 108 * K * Math.cos(w - 1.5), e[1] + 108 * K * Math.sin(w - 1.5)]]; };
    const near = P(limb(h, p));
    if (i % 10 !== 2) return `<path data-n="pose" d="${near}" fill="none" stroke="${c.line}" stroke-width="1"/>`;
    const far = limb(h, p + .5).map(([x, y], k) => k ? [x - W / 2, y] : [x, y]), f = ankle(p + .5), a = [f[0] - W / 2, f[1]];
    return `<g data-n="pose" fill="none" stroke="${c.main}" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"><path d="${near}${P([h, neck])}${P(arm(p))}"/><path d="${P([h, knee(h, a), a, toe(a, p + .5)])}${P(arm(p + .5))}" stroke="${c.line}"/><circle cx="${(neck[0] + 14 * K).toFixed(1)}" cy="${(neck[1] - 44 * K).toFixed(1)}" r="${30 * K}"/></g>`;
  };
  const curve = f => P(Array.from({ length: CYCLE * 4 + 1 }, (_, i) => f(i / 4 / CYCLE))), tile = Array.from({ length: CYCLE }, (_, i) => figure(i)).join('') + `<path d="${curve(hip)}" fill="none" stroke="${c.main}" stroke-width="1.6"/><path d="${curve(ankle)}" fill="none" stroke="${c.accent}" stroke-width="1.6"/>` + Array.from({ length: CYCLE }, (_, i) => kit.line(i * GAP, GROUND + 6, i * GAP, GROUND + (i % 5 ? 16 : 26), c.line, 1)).join('') + kit.line(0, GROUND + 6, W, GROUND + 6, c.main, 1.6);
  const node = fade(kit.layer(layer, `<g data-n="run">${[-1, 0, 1, 2, 3, 4].map(k => `<g transform="translate(${k * W},0)">${tile}</g>`).join('')}</g>`), 'linear-gradient(90deg,rgba(0,0,0,.6) 20%,#000 70%)');
  const run = node.$('run'), poses = node.$$('pose');
  return { render(at) { run.setAttribute('transform', `translate(${(-(at * 9) % W).toFixed(2)},0)`); poses.forEach((e, i) => { e.style.opacity = .7 + .3 * wave(at, 10, -(i % CYCLE) / CYCLE); }); } };
};
