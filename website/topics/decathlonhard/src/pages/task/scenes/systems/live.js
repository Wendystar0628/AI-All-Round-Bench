// 指令流、数据块和一维存储。几何在 strip.js，气温场在 field.js
import { t as say, tv } from '../../../../core/index.js';
import { clamp, g, inOut, layer, out, play, ramp, rect, rng, set, song } from '../draw.js';
import { wireSeg } from '../frame.js';
import { CELLS, NT, NX, NZ, block, corners, put, shape, square, strip } from './strip.js';
import { SIZE, colour, css, mean, tile } from './field.js';

const PINK = ['#FC95A6', '#D4657F'], HOST = ['#4A86E8', '#2255B0'], INK = '#16223a', NAVY = '#1d2c4e';
const n1 = (v) => v.toFixed(1);

// 桌面和窄屏各一套摆法
const WIDE = {
  flowBox: '0 0 1440 950', dataBox: '0 0 1440 950',
  FLOW: { from: [150, 322], corner: [596, 322], to: [596, 742], R: 130, w: 84 }, guest: [157, 322, 0.75], gate: [392, 0.76], chip: [596, 742, 0.78],
  TAPE: { from: [880, 440], corner: [880, 690], to: [2300, 690], R: 90, w: 78 }, first: 34, last: 1404,
  view: { o: [820, 430], ex: [62, 22], ez: [25, -46], fx: 0.92, fz: 0.9, h: 31, p: 40 },
};
const SLIM = {
  flowBox: '0 0 440 330', dataBox: '0 0 440 500',
  FLOW: { from: [70, 88], corner: [368, 88], to: [368, 262], R: 62, w: 56 }, guest: [68, 88, 0.55], gate: [218, 0.56], chip: [368, 262, 0.6],
  TAPE: { from: [44, 280], corner: [44, 420], to: [900, 420], R: 54, w: 50 }, first: 34, last: 432,
  view: { o: [58, 288], ex: [62, 22], ez: [25, -46], fx: 0.92, fz: 0.9, h: 28, p: 36 },
};

export default function live(root) {
  const spots = { flow: root.querySelector('[data-art="flow"]'), data: root.querySelector('[data-art="data"]') };
  const slim = matchMedia('(max-width: 1080px)');
  const state = { query: 'moment', order: 'time', at: [1, 0, NT - 1] };
  let flow, data;
  const build = () => {
    spots.flow.replaceChildren();
    spots.data.replaceChildren();
    const o = slim.matches ? SLIM : WIDE;
    flow = stream(spots.flow, o);
    data = store(spots.data, o, state, (n) => (root.querySelector('[data-jumps]').textContent = n));
  };
  build();
  const bg = lanes(root.querySelector('.lanes'));
  const run = play(root, (t, dt) => {
    bg(t);
    flow(t);
    data.render(t, dt || (run?.calm ? 9 : 0));
  });
  slim.addEventListener('change', () => (build(), run.again()));
  wireSeg(root, 'query', (v) => ((state.query = v), data.ask(), run.again()));
  wireSeg(root, 'order', (v) => ((state.order = v), data.ask(), run.again()));
  spots.data.addEventListener('click', (e) => {
    const c = e.target.closest('[data-n="cube"]');
    if (!c) return;
    state.at = c.dataset.at.split(' ').map(Number);
    data.ask();
    run.again();
  });

  // 四段耗时：点一段，这一段减半
  const box = root.querySelector('[data-spend]'), total = box.querySelector('[data-total]');
  box.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true'));
    total.textContent = `${[...box.querySelectorAll('button')].reduce((s, x) => s + x.dataset.share * (x.getAttribute('aria-pressed') === 'true' ? 0.5 : 1), 0)}%`;
  });
}

/* ---------- 背景：长短不一的条沿同一族弯道流动，远层细而慢，近层宽而快 ---------- */
function lanes(canvas) {
  const rand = rng(7), pick = (a) => a[Math.floor(rand() * a.length)], all = [], g = canvas.getContext('2d');
  const lane = (r, wide, colour, speed, sizes, gaps) => {
    const dash = [];
    let sum = 0;
    while (sum < 1500) { const a = pick(sizes), b = pick(gaps); dash.push(a, b); sum += a + b; }
    all.push({ r, wide, colour, dash, sum, speed: speed * (0.8 + 0.4 * rand()), from: rand() * sum });
  };
  for (let r = -320; r < 1500; r += 27) if (r) lane(r, 5, '#c3d2f1', 8, [14, 20, 30, 48], [12, 17, 45, 90]);
  for (let r = -345; r < 1500; r += 78) lane(r, 30, '#eef4fe', 20, [33, 52, 81, 120], [22, 35, 68, 142]);
  let w = 0, h = 0, k = 1;
  new ResizeObserver(() => { w = canvas.clientWidth; h = canvas.clientHeight; k = Math.min(w, 1600) / 1440; if (w <= 1080) k = 0.75; canvas.width = w; canvas.height = h; }).observe(canvas);
  let odd = false;
  return (t) => {
    if (!w || (odd = !odd)) return;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, w, h);
    g.setTransform(k, 0, 0, k, w / 2 - 720 * k, 0);
    for (const l of all) {
      g.strokeStyle = l.colour;
      g.lineWidth = l.wide;
      g.setLineDash(l.dash);
      g.lineDashOffset = -((l.from + t * l.speed) % l.sum);
      g.beginPath();
      if (l.r > 0) (g.moveTo(-600, 452 - l.r), g.arc(466, 452, l.r, -Math.PI / 2, 0), g.lineTo(466 + l.r, 1400));
      else (g.moveTo(-600, 452 - l.r), g.lineTo(520, 452 - l.r));
      g.stroke();
    }
  };
}

/* ---------- 指令流：三条等长的目标指令，对应五条长短不一的本机指令 ---------- */
const SEG = 140, SPEED = 36, GUEST = [0, 1, 2].map((i) => [i * 40, i * 40 + 27]), CODE = [[0, 10], [21, 45], [55, 63], [73, 84], [94, 117]];
function stream(host, { flowBox, FLOW, guest, gate, chip }) {
  const small = FLOW.w < 70, k = FLOW.w / 84, path = strip(FLOW), half = FLOW.w * 0.35, high = 12 * k, Y = FLOW.from[1];
  const lines = (list, x, y, size, step, c) => list.map((s, i) => song(s, x, y + (i - (list.length - 1) / 2) * step + size * 0.36, size, { a: 'middle', w: 900, c })).join('');
  const chipIcon = [0, 1, 2, 3].map((i) => rect(-20 + i * 12, -78, 5, 48, '#D4657F') + rect(-24, -74 + i * 11, 48, 5, '#D4657F')).join('') + rect(-19, -73, 38, 38, '#FC95A6') + rect(-9, -62, 18, 16, '#fff');
  const words = tv('task.systems.guest').join(' ').replace(/([\u4e00-\u9fff]) (?=[\u4e00-\u9fff])/, '$1');
  const machine = `<rect x="-113" y="-106" width="226" height="212" rx="10" fill="#FFF4F6" stroke="#D4657F" stroke-width="2.5" stroke-dasharray="10 8"/><path d="M-19 28H19L25 46H-25Z" fill="#E9A9B7"/><rect x="-83" y="-94" width="166" height="122" rx="7" fill="#fff" stroke="#D4657F" stroke-width="2.5"/><rect x="-74" y="-85" width="148" height="104" fill="#FFE6EA"/>`
    + `<g transform="translate(-2 0)">${chipIcon}</g>` + song(words, 0, 6, /[a-z]/.test(words) ? 25 : 30, { a: 'middle', w: 900, c: INK })
    + '<rect x="-73" y="54" width="146" height="42" rx="4" fill="#fff" stroke="#D4657F" stroke-width="2"/>' + [0, 1, 2].map((r) => Array.from({ length: 9 }, (_, i) => rect(-65 + i * 14.6, 60.5 + r * 11, 11, 8, '#F9C2CD')).join('')).join('');
  const sign = [0, 1, 2].map((i) => rect(-62 + i * 15, 0, 10, 22, '#FC95A6')).join('') + '<path d="M-10 11h12m-6 -6l6 6l-6 6" fill="none" stroke="#fff" stroke-width="2.5"/>' + [[0, 5], [8, 13], [24, 4], [31, 6], [40, 13]].map(([u, w]) => rect(13 + u, 0, w, 22, '#8FB8F5')).join('');
  const word = say('task.systems.gate');
  const svg = layer(host, flowBox, `<defs><linearGradient id="lid" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff"/><stop offset=".55" stop-color="#EDF2FB"/><stop offset="1" stop-color="#C6D2E8"/></linearGradient></defs>`
    + '<path data-n="bed" fill="#c9d8f3"/><path data-n="bed" fill="none" stroke="#fff" stroke-width="2.5"/>'
    + `<g fill="#2A4FA8" opacity=".16"><path data-n="cast"/><path data-n="cast"/></g>`
    + g('machine', machine) + g('pink', Array.from({ length: 8 }, () => block(...PINK)).join('')) + g('blue', Array.from({ length: 34 }, () => block(...HOST)).join(''))
    + g('gate', block('#24407e', '#142650', 'stroke="#6f93d8" stroke-width="1.5"') + g('word', song(word, gate[0], Y - (word.length > 3 ? 20 : 24) * gate[1] * 1.33, (word.length > 3 ? 34 : 62) * gate[1], { a: 'middle', w: 900, c: '#fff' }) + `<g transform="translate(${gate[0]} ${Y - 10 * gate[1]}) scale(${gate[1]})">${sign}</g>`))
    + g('chip', block('#4C80DC', '#2450A2') + Array.from({ length: 6 }, () => block('#E8C877', '#A97E00')).join('') + block('url(#lid)', '#8FA0C2', 'stroke="#fff" stroke-width="1.5"') + g('word', lines(tv('task.systems.host'), chip[0], chip[1] - 25 * chip[2], (tv('task.systems.host')[0].length > 2 ? 44 : 50) * chip[2], 54 * chip[2], INK))), small ? 'art slim' : 'art');
  const kids = (name) => [...svg.$(name).children].filter((e) => e.dataset.n === 'block');
  const pinks = kids('pink'), blues = kids('blue'), beds = svg.$$('bed'), casts = svg.$$('cast');
  const rise = (name, q, faces) => {
    kids(name).forEach((node, i) => { const [p, base, h] = faces[i]; put(node, q > 0 ? p.map(([x, y]) => [x, y - base * q]) : null, h * q); });
    svg.$(name).querySelector('[data-n=word]').style.opacity = ramp(q, 0.5, 0.95);
  };
  const cast = (x, y, w, h, q) => (q > 0 ? shape([[x + w / 2, y - h / 2 + 5], [x + w / 2 + 16 * q, y - h / 2 + 18 * q], [x + w / 2 + 16 * q, y + h / 2 + 12 * q], [x - w / 2 + 16 * q, y + h / 2 + 12 * q], [x - w / 2, y + h / 2], [x + w / 2, y + h / 2]]) : '');
  const [cx, cy, ck] = chip, at = (u, v) => [cx + u * ck, cy + v * ck];
  const lid = [[-66, -76], [66, -76], [66, -66], [76, -66], [76, 66], [66, 66], [66, 76], [-66, 76], [-66, 66], [-76, 66], [-76, -66], [-66, -66]].map((p) => at(...p));
  const caps = [[-86, -60], [-86, -36], [-86, 40], [86, -60], [86, 20], [86, 44]];
  const [gx, gk] = gate, seg = SEG * k, IN = gx - FLOW.from[0], END = path.length - (FLOW.to[1] - cy) - 30, OUT = (113 * guest[2] + guest[0]) - FLOW.from[0] - 4;
  svg.$('machine').setAttribute('transform', `translate(${guest[0]} ${guest[1]}) scale(${guest[2]})`);
  let done = -1;
  return (t) => {
    const q = Math.min(1, ramp(t, 0.1, 1.1));
    if (done < 1) {
      const d = shape(path.band(0, Math.max(1, path.length * q), -FLOW.w / 2, FLOW.w / 2));
      beds.forEach((b) => set(b, { d }));
      svg.$('machine').style.opacity = ramp(t, 0, 0.4);
      const a = ramp(t, 0.35, 0.85), b = ramp(t, 0.7, 1.3);
      rise('gate', a, [[square(gx, Y, 164 * gk, 150 * gk), 0, 40 * gk]]);
      rise('chip', b, [[square(cx, cy, 204 * ck), 0, 12 * ck], ...caps.map(([u, v]) => [square(...at(u, v), 12 * ck, 16 * ck), 12 * ck, 6 * ck]), [lid, 12 * ck, 20 * ck]]);
      set(casts[0], { d: cast(gx, Y, 164 * gk, 150 * gk, a) });
      set(casts[1], { d: cast(cx, cy, 204 * ck, 204 * ck, b) });
      if (b >= 1) done = 1;
    }
    const front = ramp(t, 0.5, 2, (x) => x) * path.length, shift = (t * SPEED * k) % seg;
    const go = (parts, nodes, a, b) => {
      let i = 0;
      for (let j = -1; j * seg + shift < b - a; j++) for (const [u, v] of parts) {
        const p = Math.max(a, a + j * seg + shift + u * k), r = Math.min(b, front, a + j * seg + shift + v * k);
        if (r - p > 1 && i < nodes.length) put(nodes[i++], path.band(p, r, -half, half, 10), high);
      }
      while (i < nodes.length) put(nodes[i++], null, 0);
    };
    go(GUEST, pinks, OUT, IN);
    go(CODE, blues, IN, END);
  };
}

/* ---------- 数据块和一维存储 ---------- */
function store(host, { dataBox, TAPE, first, last, view }, state, count) {
  const tape = strip(TAPE), total = CELLS.length, small = TAPE.w < 60, high = small ? 9 : 13;
  const stop = tape.length - (TAPE.to[0] - last), pitch = (stop - first) / total, half = TAPE.w / 2 - (small ? 6 : 9), gap = Math.min(1.6, pitch * 0.11);
  // 在带子上排第几格：按时间连续时，同一地点的几个时刻挨在一起；按空间连续时，同一时刻的各个地点挨在一起
  const slot = ([x, z, t], order) => (order === 'time' ? ((NZ - 1 - z) * NX + x) * NT + t : (t * NZ + (NZ - 1 - z)) * NX + x);
  const wanted = ([x, z, t]) => (state.query === 'moment' ? t === state.at[2] : x === state.at[0] && z === state.at[1]);
  const tone = CELLS.map((c) => colour(mean(...c)));
  const cubes = CELLS.map(([x, z, t]) => g('cube', `<path/><path/><image href="${tile(x, z, t)}" width="${SIZE}" height="${SIZE}" preserveAspectRatio="none"/><image href="${tile(x, z, t, true)}" width="${SIZE}" height="${SIZE}" preserveAspectRatio="none"/><path fill="none"/>`, `data-at="${x} ${z} ${t}" stroke-linejoin="round"`)).join('');
  const { o, ex, ez } = view, high0 = (NT - 1) * view.p + view.h;
  // 三条轴：时间朝上，两条空间沿底边
  const ax = [o[0] - 22, o[1] + 4], up = [ax[0], ax[1] - high0 - 16], south = [o[0] + 4, o[1] + 20], east = [o[0] + NX * ex[0] + 4, o[1] + NX * ex[1] + 18];
  const arrow = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], p = [-u[1], u[0]]; return `M${a}L${b}M${b[0] - u[0] * 8 + p[0] * 4} ${b[1] - u[1] * 8 + p[1] * 4}L${b}L${b[0] - u[0] * 8 - p[0] * 4} ${b[1] - u[1] * 8 - p[1] * 4}`; };
  const size = small ? 15 : 16;
  const axes = `<path d="${arrow(ax, up)}${arrow(south, east)}" fill="none" stroke="${NAVY}" stroke-width="1.4"/>`
    + song(say('task.systems.time'), ax[0] - 8, (ax[1] + up[1]) / 2, size, { a: 'middle', w: 700, c: INK, more: `transform="rotate(-90 ${ax[0] - 8} ${(ax[1] + up[1]) / 2})"` })
    + song(say('task.systems.place'), (south[0] + east[0]) / 2 - 6, (south[1] + east[1]) / 2 + 20, size, { a: 'middle', w: 700, c: INK, more: `transform="rotate(${(Math.atan2(ex[1], ex[0]) * 180) / Math.PI} ${(south[0] + east[0]) / 2 - 6} ${(south[1] + east[1]) / 2 + 20})"` });
  const svg = layer(host, dataBox, '<path data-n="bed" fill="#c9d8f3"/><path data-n="bed" fill="none" stroke="#fff" stroke-width="2.5"/>'
    + g('cells', Array.from({ length: total }, () => block('#fff', '#000')).join('')) + g('hops') + '<circle data-n="ball" fill="#ffde57" stroke="#16223a" stroke-width="2.5"/>'
    + '<path data-n="shade" fill="#2A4FA8" opacity=".14"/>' + g('axes', axes) + g('map', cubes), small ? 'art slim' : 'art');
  const boxes = svg.$$('cube'), cells = [...svg.$('cells').children], beds = svg.$$('bed'), ball = svg.$('ball'), hops = svg.$('hops');
  const foot = (x, z, u = 0, v = 0) => [o[0] + x * ex[0] + z * ez[0] + u, o[1] + x * ex[1] + z * ez[1] + v];
  const now = CELLS.map((c) => ({ s: slot(c, state.order), up: 0, on: 0, lift: 0 }));
  const edge = TAPE.w / 2 + (small ? 10 : 15), LEAP = small ? 24 : 38; // 跳转画在带子的外侧
  let runs = [], clock = 0, moved = 1, from = null, asked = 0, shown = -1;

  const point = (s, v) => tape.at(s, v), mid = (i) => first + (i + 0.5) * pitch;
  function ask() {
    from = now.map((c) => c.s);
    const same = CELLS.every((c, i) => slot(c, state.order) === from[i]);
    moved = same ? 1 : 0;
    clock = same ? 0 : -0.75;
    asked += 1;
    shown = -1;
    const at = CELLS.filter(wanted).map((c) => slot(c, state.order)).sort((a, b) => a - b);
    runs = [];
    for (const i of at) if (runs.length && runs.at(-1)[1] === i - 1) runs.at(-1)[1] = i;
      else runs.push([i, i]);
    // 读一格 0.13 秒，跳一次 0.38 秒
    let t = 0;
    runs = runs.map(([a, b], j) => { const r = { a, b, t0: t + (j ? 0.38 : 0) }; t = r.t1 = r.t0 + (b - a + 1) * 0.13; return r; });
    hops.innerHTML = runs.slice(1).map((r, j) => { const a = mid(runs[j].b), b = mid(r.a), p = Array.from({ length: 13 }, (_, i) => { const u = i / 12; return point(a + (b - a) * u, edge + LEAP * 4 * u * (1 - u) * Math.min(1, (b - a) / (pitch * 3))).map((v) => v.toFixed(1)); }); return `<path d="M${p.join('L')}" fill="none" stroke="${NAVY}" stroke-width="${small ? 1.6 : 2}" stroke-linecap="round"/>`; }).join('');
    count(runs.length - 1);
  }
  ask();
  CELLS.forEach((c, i) => {
    const [side, front, , , line] = boxes[i].children;
    set(side, { fill: css(tone[i], 0.42) });
    set(front, { fill: css(tone[i], 0.12) });
    set(line, { stroke: css(tone[i], 0.55), 'stroke-width': 1 });
  });
  const hue = (i, on) => (on ? ['#FFDE57', '#C99B00'] : [css(tone[i]), css(tone[i], 0.45)]);
  let laid = 0;
  return {
    ask,
    render(t, dt) {
      const near = 1 - Math.exp(-9 * dt);
      if (laid < 1) {
        laid = ramp(t, 0.35, 1.3);
        const d = shape(tape.band(0, Math.max(1, tape.length * laid), -TAPE.w / 2, TAPE.w / 2));
        beds.forEach((b) => set(b, { d }));
        svg.$('axes').style.opacity = ramp(t, 1.1, 1.6);
      }
      if (moved < 1) moved = Math.min(1, moved + dt / 0.85);
      // 数据块：读到的一层或一列亮起来，层与层之间让开一条缝
      CELLS.forEach((c, i) => {
        const on = wanted(c), n = now[i], drop = ramp(t, 0.25 + c[2] * 0.16 + (c[0] + NZ - c[1]) * 0.03, 0.75 + c[2] * 0.16 + (c[0] + NZ - c[1]) * 0.03);
        const lift = state.query === 'moment' ? (c[2] > state.at[2] ? 20 : c[2] === state.at[2] ? 10 : 0) : on ? 13 : 0;
        const was = n.lift;
        n.lift += (lift - n.lift) * near;
        n.up += ((on ? 1 : 0) - n.up) * near;
        const seen = drop > 0 && drop < 1 || Math.abs(n.lift - was) > 0.01 || n.drawn !== asked || !n.whole;
        if (seen) {
          const q = corners(view, c, n.lift + (1 - drop) * 60), [side, front, img, gold, line] = boxes[i].children, d = shape([q.a, q.b, q.c, q.d]);
          boxes[i].style.opacity = drop;
          set(side, { d: shape([q.b, q.c, q.c0, q.b0]), fill: on ? '#D9A814' : css(tone[i], 0.42) });
          set(front, { d: shape([q.a, q.b, q.b0, q.a0]), fill: on ? '#FFDE57' : css(tone[i], 0.12) });
          const m = `matrix(${[(q.b[0] - q.a[0]) / SIZE, (q.b[1] - q.a[1]) / SIZE, (q.d[0] - q.a[0]) / SIZE, (q.d[1] - q.a[1]) / SIZE, ...q.a].map((v) => v.toFixed(3)).join(' ')})`;
          set(img, { transform: m });
          set(gold, { transform: m });
          gold.style.display = on ? '' : 'none';
          set(line, { d, stroke: on ? '#A97E00' : css(tone[i], 0.55) });
          n.drawn = asked;
          n.whole = drop >= 1;
        }
        // 带子上的一格
        const to = slot(c, state.order), e = inOut(clamp(moved * 1.35 - (i / total) * 0.35));
        n.s = from[i] + (to - from[i]) * e;
        const show = ramp(t, 0.55 + n.s * 0.018, 0.75 + n.s * 0.018), at = first + n.s * pitch + gap, node = cells[i];
        const fly = moved < 1 ? Math.sin(Math.PI * e) * Math.min(26, Math.abs(to - from[i]) * 2) : 0;
        if (n.whole2 !== asked || moved < 1 || show < 1 || Math.abs(n.up - (on ? 1 : 0)) > 0.004) {
          const [a, b] = hue(i, on);
          put(node, show > 0 ? tape.band(at, at + (pitch - 2 * gap) * show, -half, half) .map(([x, y]) => [x, y - fly]) : null, 3 + n.up * high);
          set(node.lastChild, { fill: a });
          set(node.firstChild, { fill: b });
          if (moved >= 1 && show >= 1 && Math.abs(n.up - (on ? 1 : 0)) <= 0.004) n.whole2 = asked;
        }
      });
      set(svg.$('shade'), { d: shape([foot(0, 0), foot(0, 0, 12, 14), foot(NX, 0, 12, 14), foot(NX, NZ, 12, 14), foot(NX, NZ)]) });
      svg.$('shade').style.opacity = 0.14 * ramp(t, 0.5, 1.1);
      // 读取头：连续的一笔划过，分散的一段一段跳
      const ready = ramp(t, 1.5, 1.9) * (moved >= 1 ? 1 : 0);
      if (t > 1.6) clock += dt;
      const len = runs.at(-1).t1, u = clamp(clock, 0, 1e9) % (len + 1.6), first1 = clock < len + 1.6;
      let s = mid(runs[0].a) - pitch / 2, v = edge, k = 0;
      runs.forEach((r, j) => {
        if (u >= r.t0) (s = first + r.a * pitch + clamp((u - r.t0) / (r.t1 - r.t0)) * (r.b - r.a + 1) * pitch, (v = edge), (k = j));
        else if (j && u >= runs[j - 1].t1) { const q = inOut(clamp((u - runs[j - 1].t1) / 0.38)), a = mid(runs[j - 1].b), b = mid(r.a); s = a + (b - a) * q; v = edge + LEAP * 4 * q * (1 - q) * Math.min(1, (b - a) / (pitch * 3)); k = j; }
      });
      const p = point(s, v);
      set(ball, { cx: n1(p[0]), cy: n1(p[1]), r: small ? 5 : 7 });
      ball.style.opacity = ready;
      [...hops.children].forEach((h, j) => (h.style.opacity = ready * (j < k || !first1 ? (j === k - 1 && u < len ? 1 : 0.45) : 0.12)));
      const n = first1 && t > 1.6 && dt < 1 ? k : runs.length - 1;
      if (n !== shown && t > 1.6) count((shown = n));
    },
  };
}
