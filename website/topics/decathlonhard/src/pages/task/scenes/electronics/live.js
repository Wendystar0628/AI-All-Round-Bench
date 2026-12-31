// 电子的操作：转动驱动板、转动电机、调开关速度
import { t as say } from '../../../../core/index.js';
import { mountStage } from '../../../../stage/index.js';
import { clamp, lerp, play, ramp, sheet, smooth, inOut } from '../draw.js';
import { flow } from './flow.js';
import { SLIM, WIDE } from './layout.js';

export default function live(root) {
  const $ = (q) => root.querySelector(q), slim = matchMedia('(max-width: 1080px)');
  const back = sheet($('.el-back'), () => run?.again()), front = sheet($('.el-front'), () => run?.again());
  const pic = (img) => (img.complete || img.addEventListener('load', () => run?.again()), img), pics = { knee: pic($('[data-knee]')), battery: pic($('[data-battery]')) };
  let L, art, pads = null, angle = 60, hold = 0, speed = 0.42, want = speed, model = null;
  const lay = () => ((L = slim.matches ? SLIM : WIDE), (art = flow(L, pics)), (pads = null));
  lay();
  slim.addEventListener('change', () => (lay(), run.again()));
  const stage = mountStage($('.stage'), () => import('./model.js'), { onPads: (p) => ((pads = p), run?.calm && draw(60)) }, { always: true, margin: 200 });
  stage.on((m) => (model = m));

  const zoom = (s) => { const k = Math.min(s.w, slim.matches ? 720 : 1600) / L.w; return { k, x: s.w / 2 - (L.w / 2) * k }; };
  const open = ({ g, w, dpr }, s) => { const { k, x } = zoom(s); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, g.canvas.width, g.canvas.height); g.setTransform(dpr * k, 0, 0, dpr * k, dpr * x, 0); return [-x / k, (w - x) / k]; };
  let since = null;
  function draw(t) {
    if (!back.w || !front.w) return;
    art.back(back.g, t, open(back, back));
    open(front, front);
    if (!pads) return;
    since ??= t;
    const u = run?.calm ? 9 : t - since;
    if (model) Object.assign(model.state, { angle, heat: lerp(0.98, 0.1, smooth(speed)), reach: ramp(u, 0.7, 1.3, inOut) });
    art.lead(front.g, ramp(u, 1.3, 1.8));
    art.wires(front.g, t, { pads, angle, battery: pics.battery, copper: ramp(u, 0.2, 0.8, inOut), reach: ramp(u, 1.2, 1.9, inOut), show: 1 });
    if (run?.calm) stage.on(() => $('.stage').stage.s.wake());
  }

  /* ---------- 开关一次的电压：斜坡下面是发热，顶上冲出去的是尖峰 ---------- */
  const scope = $('[data-scope]'), part = (n) => scope.querySelector(`[data-n="${n}"]`), W = 424, H = 176, BASE = 158, BUS = 84, TOP = 34;
  const wave = part('wave'), hot = part('hot'), heat = part('heat'), heatText = part('heat-text'), spikeText = part('spike-text');
  function plot(s) {
    const x0 = 40, x1 = x0 + lerp(190, 15, s), A = 96 * s ** 2.4, list = [[0, BASE], [x0, BASE], [x1, BUS]];
    let top = [x1, BUS];
    for (let x = x1; x <= W; x += 1.5) { const p = [x, BUS - A * Math.sin(((x - x1) / 44) * 6.283) * Math.exp(-(x - x1) / 38)]; list.push(p); if (p[1] < top[1]) top = p; }
    const path = (l) => (l.length > 1 ? `M${l.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}` : 'M0 0'), over = top[1] < TOP;
    wave.setAttribute('d', path(list));
    hot.setAttribute('d', over ? path(list.filter((p) => p[1] < TOP + 1)) : 'M0 0');
    heat.setAttribute('d', `M${x0} ${BASE}L${x1} ${BUS}V${BASE}Z`);
    heatText.setAttribute('x', (x1 + 9).toFixed(1));
    spikeText.setAttribute('x', (top[0] + 16).toFixed(1));
    spikeText.setAttribute('y', (Math.max(16, over ? 24 : Math.min(top[1] - 8, BUS - 12))).toFixed(1));
    const words = say(`task.electronics.${over ? 'over' : 'spike'}`);
    if (spikeText.textContent !== words) spikeText.textContent = words;
    spikeText.classList.toggle('is-over', over);
  }

  const run = play(root, (t, dt) => {
    if (hold > 0) hold -= dt;
    else angle = (angle + dt * 46) % 360;
    if (Math.abs(want - speed) > 0.0005) { speed = run?.calm ? want : speed + (want - speed) * (1 - Math.exp(-9 * dt)); plot(speed); }
    draw(t);
  }, { still: 0 });
  plot(speed);
  const range = $('[data-speed]');
  range.addEventListener('input', () => { want = Number(range.value) / 100; range.parentElement.style.setProperty('--at', want); if (run.calm) (speed = want), plot(speed), draw(60); });

  /* ---------- 转电机 ---------- */
  const knob = $('.el-rotor');
  const set = (a) => { angle = (a + 360) % 360; hold = 4; knob.setAttribute('aria-valuenow', Math.round(angle)); run.calm && draw(60); };
  const at = (e) => { const r = front.g.canvas.getBoundingClientRect(), { k, x } = zoom(front); return art.turn((e.clientX - r.left - x) / k, (e.clientY - r.top) / k); };
  let from = null;
  knob.addEventListener('pointerdown', (e) => { knob.setPointerCapture(e.pointerId); from = at(e) - angle; hold = 4; e.preventDefault(); knob.focus({ preventScroll: true }); });
  knob.addEventListener('pointermove', (e) => from != null && set(at(e) - from));
  for (const n of ['pointerup', 'pointercancel']) knob.addEventListener(n, () => (from = null));
  knob.addEventListener('keydown', (e) => { const d = { ArrowLeft: 10, ArrowDown: -10, ArrowUp: 10, ArrowRight: -10 }[e.key]; if (d) (set(angle + d), e.preventDefault()); });
}
