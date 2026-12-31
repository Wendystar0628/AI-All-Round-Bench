// 成绩与开销散点图，一个型号一个点，两轴都是线性。要量文字宽度，只在浏览器里画。样式在 scatter.css。
//
//   const s = createScatter(el, data, { key, basis, ids, total, onOpen })
//     key     纵轴，'total' 或题目键。选单题时横轴是这道题的 API 换算金额
//     basis   总分的开销口径，'plan' 或 'api'
//     ids     画哪些型号，默认全部        total  (id) => 总分，自定义权重时用
//     onOpen  点一个点
//   s.update({ key, basis, ids, total })   点和线移到新位置，前沿重新计算
//   s.light(id | null)                     从图外点亮一个型号        s.shot()  当前的画面，存图用
//   pointsOf(data, { key, basis, ids, total })   [{ id, x, y }]，没有金额的不在里面
//   frontier(points)                       前沿上的点，开销从低到高
import { scaleLinear } from 'd3';
import { fmtCNY, fmtScore, fmtTokens, fmtTotal, html, modelLabel, pick, t, vendorIcon } from '../core/index.js';
import { onEnter, reduced, tween } from '../motion.js';
import { costAmount } from '../ui/cost.js';
import { hideTip, showTip, tipRows } from '../ui/tip.js';

export function pointsOf(data, { key = 'total', basis = 'plan', ids = data.order, total = (id) => data.score(id).total } = {}) {
  return ids.map((id) => (key === 'total' ? { id, x: costAmount(data.cost(id), basis), y: total(id) } : { id, x: data.result(id, key).api_cny ?? null, y: data.result(id, key).score })).filter((p) => p.x != null && p.y != null);
}

export function frontier(points) {
  let top = -1;
  return [...points].sort((a, b) => a.x - b.x || b.y - a.y).filter((p) => p.y > top && ((top = p.y), true));
}

/* 名字紧挨着自己的点，八个方向由近到远找空处，避开别的名字、图标、折线和图边。前沿型号先放，再按得分 */
const AROUND = [[1, 0], [-1, 0], [0, -1], [0, 1], [1, -1], [1, 1], [-1, -1], [-1, 1]];
const cross = (a, b) => Math.max(0, Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1)) * Math.max(0, Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1));
function placeNames(items, bounds, lines, dots, r, h) {
  const marks = dots.map(([cx, cy]) => ({ cx, cy, x1: cx - r - 2, x2: cx + r + 2, y1: cy - r - 2, y2: cy + r + 2 }));
  const trail = lines.flatMap(([a, b]) => {
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 6));
    return Array.from({ length: n + 1 }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]).map(([x, y]) => ({ x1: x - 2, x2: x + 2, y1: y - 2, y2: y + 2 }));
  });
  const taken = [];
  const out = new Map();
  for (const it of items) {
    let best = null;
    for (const gap of [4, 9, 15, 23, 32]) {
      for (const [dx, dy] of AROUND) {
        const e = dx && dy ? r * Math.SQRT1_2 + gap * 0.7 : r + gap;
        const x1 = dx > 0 ? it.x + e : dx < 0 ? it.x - e - it.w : it.x - it.w / 2;
        const y1 = dy > 0 ? it.y + e : dy < 0 ? it.y - e - h : it.y - h / 2;
        const box = { x1, x2: x1 + it.w, y1, y2: y1 + h };
        let cost = gap * 0.6 + (dx && dy ? 1 : 0);
        if (box.x1 < bounds.x1 || box.x2 > bounds.x2 || box.y1 < bounds.y1 || box.y2 > bounds.y2) cost += 1e6;
        for (const b of taken) cost += cross(box, b) * 4;
        for (const m of marks) if (m.cx !== it.x || m.cy !== it.y) cost += cross(box, m) * 3;
        for (const d of trail) cost += cross(box, d) * 2;
        if (!best || cost < best.cost) best = { cost, box, free: gap * 0.6 };
      }
      if (best.cost <= best.free + 1) break;
    }
    taken.push(best.box);
    out.set(it.id, { ...best.box, clear: best.cost < 60 });
  }
  return out;
}

export function createScatter(el, data, { key = 'total', basis = 'plan', ids, total, onOpen } = {}) {
  el.classList.add('sc');
  let how = { key, basis, ids, total };
  let pts = [];
  let front = [];
  let box = null;
  let at = new Map(); // 此刻画在哪里
  let to = new Map(); // 要去的位置
  let names = new Map();
  let hot = null;
  let ready = false;

  const few = () => pts.length < 2;
  const small = () => el.clientWidth < 640;
  const fmtY = (v) => (how.key === 'total' ? fmtTotal(v) : fmtScore(v));
  const xTitle = () => t(`common.scatter.x.${how.key === 'total' ? how.basis : 'task'}`);
  const yTitle = () => (how.key === 'total' ? t('common.scatter.y') : pick(data.task(how.key).area));
  const vendorLines = () => {
    const by = Map.groupBy(pts, (p) => data.model(p.id).vendor);
    return [...by].map(([vendor, list]) => [vendor, frontier(list)]).filter(([, list]) => list.length > 1);
  };

  function measure() {
    const w = el.clientWidth;
    const m = small() ? { l: 34, r: 14, t: 34, b: 48 } : { l: 52, r: 26, t: 38, b: 56 };
    const h = small() ? Math.round(w * 1.3) : Math.min(680, Math.max(500, Math.round(w * 0.5)));
    const x = scaleLinear([0, Math.max(...pts.map((p) => p.x)) * 1.06 || 1], [m.l, w - m.r]).nice(small() ? 4 : 9);
    const y = scaleLinear([0, 100], [h - m.b, m.t]);
    box = { w, h, m, x, y, r: small() ? 11 : 15 };
    to = new Map(pts.map((p) => [p.id, [x(p.x), y(p.y)]]));
  }

  const path = (list) => `M${list.map((p) => (at.get(p.id) ?? to.get(p.id)).map((v) => v.toFixed(1)).join(' ')).join('L')}`;
  function lines() {
    el.querySelector('.sc-front').setAttribute('d', path(front));
    for (const p of el.querySelectorAll('.sc-vendor')) p.setAttribute('d', path(vendorLines().find(([v]) => v === p.dataset.vendor)[1]));
    for (const p of el.querySelectorAll('.sc-point')) p.style.transform = `translate(${at.get(p.dataset.id).map((v) => `${v}px`).join(',')})`;
  }

  function draw({ still = false } = {}) {
    pts = pointsOf(data, how);
    front = frontier(pts);
    if (few()) {
      box = null;
      el.style.height = '';
      el.innerHTML = String(html`<p class="empty">${t('common.scatter.few')}</p>`);
      return;
    }
    const from = at;
    measure();
    const { w, h, m, x, y } = box;
    if (!el.querySelector('svg')) el.innerHTML = '<svg class="sc-axes" aria-hidden="true"></svg><svg class="sc-lines" aria-hidden="true"><g class="sc-vendors"></g><path class="sc-front"/><path class="sc-guide"/></svg><div class="sc-points"></div><b class="sc-at num" aria-hidden="true"></b><b class="sc-at num" aria-hidden="true"></b>';
    el.style.height = `${h}px`;
    el.style.setProperty('--r', `${box.r}px`);
    el.querySelector('.sc-axes').innerHTML = String(html`
      ${[20, 40, 60, 80, 100].map((v) => html`<path class="sc-grid" d="M${m.l} ${y(v)}H${w - m.r}"/>`)}<path class="sc-base" d="M${m.l} ${m.t - 8}V${h - m.b}H${w - m.r}"/>
      ${x.ticks(small() ? 4 : 9).map((v) => html`<path class="sc-tick" d="M${x(v)} ${h - m.b}v6"/><text x="${x(v)}" y="${h - m.b + 23}" text-anchor="middle">${v.toLocaleString('en-US')}</text>`)}
      ${[0, 20, 40, 60, 80, 100].map((v) => html`<text x="${m.l - 10}" y="${y(v) + 5}" text-anchor="end">${v}</text>`)}
      <text class="sc-title" x="${w - m.r}" y="${h - 6}" text-anchor="end">${xTitle()}</text><text class="sc-title" x="${m.l + 8}" y="${m.t - 16}">${yTitle()}</text>`);
    const layer = el.querySelector('.sc-points');
    const old = new Map([...layer.children].map((n) => [n.dataset.id, n]));
    for (const [id, n] of old) if (!to.has(id)) n.remove();
    for (const p of pts) if (!old.has(p.id)) layer.insertAdjacentHTML('beforeend', String(point(p.id)));
    for (const n of layer.children) {
      const p = pts.find((q) => q.id === n.dataset.id);
      n.classList.toggle('is-front', front.includes(p));
      n.setAttribute('aria-label', `${modelLabel(data.model(p.id))}, ${fmtY(p.y)}, ${fmtCNY(p.x)}`);
    }
    el.querySelector('.sc-vendors').innerHTML = String(html`${vendorLines().map(([v]) => html`<path class="sc-vendor" data-vendor="${v}"/>`)}`);
    el.classList.add('is-moving');
    const start = new Map(pts.map((p) => [p.id, from.get(p.id) ?? [to.get(p.id)[0], h - m.b]]));
    const go = (k) => {
      at = new Map(pts.map((p) => [p.id, to.get(p.id).map((v, i) => start.get(p.id)[i] + (v - start.get(p.id)[i]) * k)]));
      lines();
      if (k < 1) return;
      el.classList.remove('is-moving');
      label();
    };
    if (still || reduced()) go(1);
    else tween(0, 1, go, { ms: from.size ? 500 : 900, key: el });
    paintHot();
  }

  const point = (id) => html`<button type="button" class="sc-point" data-id="${id}"><span class="sc-seal">${vendorIcon(data.model(id))}</span><span class="sc-name">${data.model(id).name}</span></button>`;

  function label() {
    const isFront = (id) => front.some((p) => p.id === id);
    const nodes = [...el.querySelectorAll('.sc-point')].sort((a, b) => isFront(b.dataset.id) - isFront(a.dataset.id) || to.get(a.dataset.id)[1] - to.get(b.dataset.id)[1]);
    const ways = [front, ...vendorLines().map(([, l]) => l)].flatMap((l) => l.slice(1).map((p, i) => [to.get(l[i].id), to.get(p.id)]));
    const hgt = small() ? 17 : 20;
    names = placeNames(nodes.map((n) => ({ id: n.dataset.id, x: to.get(n.dataset.id)[0], y: to.get(n.dataset.id)[1], w: n.lastElementChild.offsetWidth })), { x1: box.m.l + 3, x2: box.w, y1: 4, y2: box.h - box.m.b - 2 }, ways, [...to.values()], box.r, hgt);
    for (const n of nodes) {
      const b = names.get(n.dataset.id);
      const [x, y] = to.get(n.dataset.id);
      n.lastElementChild.style.cssText = `left:${b.x1 - x}px;top:${b.y1 - y}px`;
      b.on = isFront(n.dataset.id) || (b.clear && (!small() || pts.length < 8)); // 窄屏点多时只写前沿上的
      n.classList.toggle('is-named', b.on);
    }
  }

  function paintHot() {
    const on = hot && to.has(hot) && box;
    el.classList.toggle('is-hot', !!on);
    const vendor = on && data.model(hot).vendor;
    for (const n of el.querySelectorAll('.sc-point')) {
      n.classList.toggle('is-current', on && n.dataset.id === hot);
      n.classList.toggle('is-kin', on && data.model(n.dataset.id).vendor === vendor);
    }
    for (const n of el.querySelectorAll('.sc-vendor')) n.classList.toggle('is-kin', n.dataset.vendor === vendor);
    const marks = el.querySelectorAll('.sc-at');
    if (!on || !marks.length) return;
    const [x, y] = to.get(hot);
    const { m, h } = box;
    const p = pts.find((q) => q.id === hot);
    el.querySelector('.sc-guide').setAttribute('d', `M${x} ${y}V${h - m.b}M${x} ${y}H${m.l}`);
    marks[0].textContent = fmtCNY(p.x);
    marks[0].style.cssText = `left:${x}px;top:${h - m.b + 5}px`;
    marks[1].textContent = fmtY(p.y);
    marks[1].style.cssText = `left:${m.l - 5}px;top:${y}px`;
  }

  function tip(id) {
    const m = data.model(id);
    const p = pts.find((q) => q.id === id);
    const c = data.cost(id);
    const single = how.key !== 'total';
    const better = front.filter((q) => q.x <= p.x && q.y >= p.y && q !== p).at(-1);
    showTip(html`${tipRows(modelLabel(m), [
      [single ? t('common.scale.score') : t('common.scale.total'), fmtY(p.y)],
      [t(`common.cost.${single ? 'api' : how.basis}`), fmtCNY(p.x, single ? data.result(id, how.key).estimated : c.estimated)],
      [t('common.cost.tokens'), fmtTokens(single ? data.result(id, how.key).tokens : c.tokens)],
    ])}<p class="tip-foot">${better ? t('common.scatter.beaten', { name: data.model(better.id).name }) : t('common.scatter.on')}</p>`, el.querySelector(`.sc-point[data-id="${CSS.escape(id)}"] .sc-seal`), { gap: 12 });
  }

  const light = (id, withTip) => {
    if (id === hot) return;
    hot = id;
    paintHot();
    if (id && withTip && to.has(id)) tip(id);
    else hideTip();
  };
  const idOf = (e) => e.target.closest?.('.sc-point')?.dataset.id ?? null;
  el.addEventListener('pointerover', (e) => e.pointerType === 'mouse' && light(idOf(e), true));
  el.addEventListener('pointerleave', () => light(null));
  el.addEventListener('focusin', (e) => e.target.matches(':focus-visible') && light(idOf(e), true));
  el.addEventListener('focusout', () => light(null));
  el.addEventListener('click', (e) => idOf(e) && (light(null), onOpen?.(idOf(e))));

  onEnter(el, () => {
    ready = true;
    draw();
    let width = el.clientWidth;
    new ResizeObserver(() => {
      if (!el.clientWidth || el.clientWidth === width) return;
      width = el.clientWidth;
      draw({ still: true });
    }).observe(el);
    document.fonts.ready.then(() => box && !el.classList.contains('is-moving') && label());
  });

  return {
    el,
    light,
    update(next) {
      how = { ...how, ...next };
      hot = null;
      if (ready) draw();
    },
    shot: () => box && { ...box, front, vendors: vendorLines(), at: to, names, pts, xTitle: xTitle(), yTitle: yTitle() },
  };
}
