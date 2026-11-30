// 票选页（votes/）的脚本：票选部件由 votes.js 接；这里画「票数的增长」（docs/votes.md 4.4）。
//
//   数据  票箱的 /history（公开只读，和 /tally 一样缓存 30 秒）：
//           { updated, since, voters: [毫秒…], tasks: { 题key: { 型号id: [[毫秒, 增减], …] } } }
//         tasks 是投票流水：每投一票 +1、每撤一票 −1，改投是旧作品 −1、新作品 +1（对账修正可能是别的整数），按时间排好；
//         流水开始记以前的票在开始记的那一刻按投出时间补记成 +1，since 是开始记的那一刻（没有时为 null），那以前撤回的票没有记录。
//         voters 是每位观测者第一次来的时间。旧的形状（每件作品只有一串投出时间）也认，当作每一项 +1。
//         进页面取一次，页面停在前台时每分钟取一次。取不到时写一句「票箱暂时关着」，不画。
//   图    一张 SVG，上下两块共用一根时间轴：上面每位设计师一条阶梯线（流水累加：投票上一格，撤票落一格），下面一条观测者人数的累计线。
//         横轴从第一票画到现在（北京时间），刻度按时间跨度挑（不到一小时按分钟，几小时按小时，几天按天），标签按宽度留够间距；
//         纵轴各用一根，按看得到的数据取整齐的上限、留一点余量。线的末端标当前票数，挤在一起时上下错开。
//         悬停或键盘（← →）：一根竖向参考线，一张纸签写那一刻各条线的数；点一下（触屏点一下）钉住，点图外面或 Esc 收起。
//   筛选  卷（十卷合计或某一卷）、设计师（勾选看哪几位，选满就是全部）。记在 sessionStorage 的 ae.growth，并写进地址
//         ?vol=<题key>&show=<型号id>,<型号id>（全部时去掉）；带着地址打开就是同一个筛选。筛选只改看什么，颜色跟着设计师固定。
//   表格  「曲线 / 表格」切换：表格的行是时间轴上的刻度和「现在」，列是看得到的设计师和观测者人数。
//   图注  section 的说明是固定的一句；下面一行（[data-growth-since]）写流水从什么时候起记（since 有时写北京时间，没有时只写那以前撤回的票没有记录）。
// 文案在 votes.json 的 growth（由 #ae-votes 写进页面），颜色和名单在这一块的 data-growth（构建时定）。
import './votes.js';

const root = document.querySelector('[data-vote-growth]');
const cfgNode = document.getElementById('ae-votes');
if (root && cfgNode) start(root, JSON.parse(cfgNode.textContent));

function start(root, cfg) {
  const meta = JSON.parse(root.dataset.growth);
  const plural = new Intl.PluralRules(cfg.lang === 'en' ? 'en' : 'zh-CN');
  const NS = 'http://www.w3.org/2000/svg';
  const HOUR = 3600e3, DAY = 24 * HOUR, BJ = 8 * HOUR;
  const $ = (sel) => root.querySelector(sel);
  const $$ = (sel) => [...root.querySelectorAll(sel)];
  const pad = (n) => String(n).padStart(2, '0');

  function tr(key, vars = {}) {
    let v = `growth.${key}`.split('.').reduce((o, k) => (o == null ? o : o[k]), cfg.t);
    if (v && typeof v === 'object') v = v[plural.select(+(vars.n ?? 0))] ?? v.other;
    return typeof v === 'string' ? v.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)) : '';
  }
  const nameOf = (id) => cfg.models[id]?.name ?? id;

  /* ---------- 北京时间 ---------- */
  const bj = (ms) => new Date(ms + BJ);
  const dayOf = (ms) => { const d = bj(ms); return `${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };
  const hmOf = (ms) => { const d = bj(ms); return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`; };
  const stamp = (ms) => `${dayOf(ms)} ${hmOf(ms)}`;

  /* ---------- 筛选：卷、设计师；sessionStorage 和地址 ---------- */
  const KEY = 'ae.growth';
  const ids = meta.ids;
  const tasks = Object.keys(meta.tasks);
  const filter = (() => {
    const q = new URLSearchParams(location.search);
    let saved = {};
    try { saved = JSON.parse(sessionStorage.getItem(KEY) || '{}') ?? {}; } catch { /* 存不了就用缺省 */ }
    const fromURL = q.has('vol') || q.has('show');
    const vol = fromURL ? q.get('vol') ?? '' : saved.vol ?? '';
    const show = fromURL ? (q.get('show') ?? '').split(',').filter(Boolean) : saved.show ?? [];
    const set = new Set(show.filter((id) => ids.includes(id)));
    return { vol: tasks.includes(vol) ? vol : '', show: set.size ? set : new Set(ids) };
  })();
  let view = 'chart';

  function persist() {
    const all = ids.every((id) => filter.show.has(id));
    const show = all ? null : ids.filter((id) => filter.show.has(id));
    try { sessionStorage.setItem(KEY, JSON.stringify({ vol: filter.vol, show: show ?? [] })); } catch { /* 存不了就只在这一页里记着 */ }
    const url = new URL(location.href);
    if (filter.vol) url.searchParams.set('vol', filter.vol); else url.searchParams.delete('vol');
    if (show) url.searchParams.set('show', show.join(',')); else url.searchParams.delete('show');
    const next = url.pathname + url.search.replace(/%2C/gi, ',') + url.hash;
    if (next !== location.pathname + location.search + location.hash) history.replaceState(history.state, '', next);
  }

  const volSelect = $('[data-growth-vol]');
  const boxes = $$('[data-growth-who]');
  volSelect.value = filter.vol;
  /** 这一卷里有作品的设计师（十卷合计时是全部） */
  const inVol = (id) => !filter.vol || meta.tasks[filter.vol].includes(id);

  function syncControls() {
    for (const b of boxes) {
      const id = b.value, here = inVol(id);
      b.checked = filter.show.has(id);
      const chip = b.closest('.vg-chip');
      chip.classList.toggle('is-absent', !here);
      chip.title = here ? '' : tr('noWork', { name: nameOf(id) });
    }
    for (const v of $$('[data-growth-view]')) v.setAttribute('aria-pressed', String(v.dataset.growthView === view));
  }

  volSelect.addEventListener('change', () => { filter.vol = volSelect.value; persist(); render(); });
  for (const b of boxes) {
    b.addEventListener('change', () => {
      if (!b.checked && filter.show.size === 1 && filter.show.has(b.value)) {
        // 至少留一位：最后一位不能取消
        b.checked = true;
        b.closest('.vg-chip').animate({ opacity: [0.4, 1] }, { duration: 300 });
        note(tr('keepOne'), true);
        return;
      }
      if (b.checked) filter.show.add(b.value); else filter.show.delete(b.value);
      persist();
      render();
    });
  }
  $('[data-growth-all]').addEventListener('click', () => { filter.show = new Set(ids); persist(); render(); });
  for (const v of $$('[data-growth-view]')) v.addEventListener('click', () => { view = v.dataset.growthView; render(); });

  /* ---------- 数据 ---------- */
  let data = null;          // 整理过的 /history
  let status = 'loading';   // loading | open | closed
  let noteTimer = 0;

  function note(text, flash = false) {
    const el = $('[data-growth-note]');
    clearTimeout(noteTimer);
    el.textContent = text;
    el.hidden = !text;
    if (flash) noteTimer = setTimeout(() => render(), 2400);
  }

  /** 一串时间 → 升序的毫秒 */
  const times = (a) => (Array.isArray(a) ? a.map(Number).filter(Number.isFinite).sort((x, y) => x - y) : []);
  /** 一件作品的流水 → [[毫秒, 增减], …] 升序；旧形状的一个毫秒数当作 +1，增减为 0 的丢掉 */
  const ledger = (a) => (Array.isArray(a) ? a.map((e) => (Array.isArray(e) ? [Number(e[0]), Math.trunc(Number(e[1]))] : [Number(e), 1]))
    .filter(([t, d]) => Number.isFinite(t) && Number.isFinite(d) && d !== 0)
    .sort((x, y) => x[0] - y[0]) : []);

  function clean(raw) {
    if (!raw || typeof raw !== 'object' || !raw.tasks) return null;
    const since = Number(raw.since);
    const out = { since: raw.since != null && Number.isFinite(since) ? since : null, voters: times(raw.voters), tasks: {} };
    for (const t of tasks) out.tasks[t] = Object.fromEntries(meta.tasks[t].map((id) => [id, ledger(raw.tasks[t]?.[id])]));
    return out;
  }

  /** 流水 → 阶梯：{ t: [每一项的时间], v: [累加到这一项后的值], last, peak }；同一毫秒的几项合成一格 */
  function steps(events) {
    const t = [], v = [];
    let n = 0, peak = 0;
    for (const [at_, d] of events) {
      n += d;
      if (t.length && t[t.length - 1] === at_) v[v.length - 1] = n;
      else { t.push(at_); v.push(n); }
      peak = Math.max(peak, n);
    }
    return { t, v, last: n, peak };
  }

  /** 流水从什么时候起记：since 有时写北京时间，没有时只写那以前撤回的票没有记录 */
  function since() {
    const el = $('[data-growth-since]');
    if (!el) return;
    el.textContent = status === 'open' ? (data.since != null ? tr('since', { time: stamp(data.since) }) : tr('sinceNone')) : '';
    el.hidden = !el.textContent;
  }

  async function load() {
    try {
      const res = await fetch(`${cfg.api}history`, { cache: 'default' });
      if (!res.ok) throw new Error(String(res.status));
      const next = clean(await res.json());
      if (!next) throw new Error('format');
      data = next;
      status = 'open';
    } catch {
      if (!data) status = 'closed';
    }
    render();
  }

  /** 看得到的线：[{ id, color, st }]，按登记顺序；十卷合计时把各卷的流水并起来再累加。这一卷没有作品的设计师不画 */
  function series() {
    return ids.filter((id) => filter.show.has(id) && inVol(id)).map((id) => {
      const events = filter.vol ? data.tasks[filter.vol][id] : tasks.flatMap((t) => data.tasks[t][id] ?? []).sort((a, b) => a[0] - b[0]);
      return { id, color: meta.colors[id], st: steps(events) };
    });
  }
  /** 观测者人数：每位第一次来是 +1 */
  const observers = () => steps(data.voters.map((t) => [t, 1]));
  /** 阶梯线在 x 这一刻的值（不晚于 x 的最后一格） */
  function at(st, x) {
    let lo = 0, hi = st.t.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (st.t[mid] <= x) lo = mid + 1; else hi = mid; }
    return lo ? st.v[lo - 1] : 0;
  }

  /* ---------- 刻度 ---------- */

  /** 纵轴：取整齐的步长（1、2、5 × 10ⁿ），上限比最大值多一点余量，最多 n 格 */
  function niceY(max, n) {
    const top = Math.max(max * 1.08, 4);
    const raw = top / n;
    const p = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 5, 10].map((k) => k * p).find((s) => s >= raw && s >= 1) ?? Math.max(1, p * 10);
    return { step, top: Math.ceil(top / step) * step };
  }
  /** 横轴：按跨度和宽度挑步长（不到一小时按分钟，几小时按小时，几天按天），刻度落在北京时间的整分、整点、零点 */
  const MIN = 60e3;
  const STEPS = [5 * MIN, 10 * MIN, 15 * MIN, 30 * MIN, HOUR, 2 * HOUR, 3 * HOUR, 6 * HOUR, 12 * HOUR, DAY, 2 * DAY, 7 * DAY, 14 * DAY, 30 * DAY, 91 * DAY];
  function ticksX(x0, x1, width) {
    const most = Math.max(2, Math.floor(width / 92));
    const step = STEPS.find((s) => (x1 - x0) / s <= most) ?? STEPS[STEPS.length - 1];
    const first = Math.ceil((x0 + BJ) / step) * step - BJ;
    const out = [];
    for (let t = first; t <= x1; t += step) out.push(t);
    return { step, ticks: out };
  }

  /* ---------- 画 ---------- */

  const plot = $('[data-growth-plot]');
  const tip = $('[data-growth-tip]');
  let svg = null, geom = null, cursor = -1;
  let hold = null;          // 钉住的那一刻（点了图）：重画（改宽、每分钟刷新）以后参考线和纸签还在原处
  let tipY = null;          // 纸签的高度跟着指针（键盘操作时贴在顶上）

  const el = (name, attrs = {}, text) => {
    const e = document.createElementNS(NS, name);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    if (text != null) e.textContent = text;
    return e;
  };

  function render() {
    syncControls();
    since();
    if (status !== 'open') {
      note(status === 'loading' ? tr('loading') : tr('closed'));
      plot.hidden = true;
      $('[data-growth-table]').hidden = true;
      return;
    }
    const lines = series();
    const all = tasks.flatMap((t) => Object.values(data.tasks[t]).flatMap((ev) => ev.map((e) => e[0])));
    if (!all.length) {
      note(tr('none'));
      plot.hidden = true;
      $('[data-growth-table]').hidden = true;
      return;
    }
    note('');
    const x0 = Math.min(...all), x1 = Math.max(Date.now(), Math.max(...all));
    plot.hidden = view !== 'chart';
    $('[data-growth-table]').hidden = view !== 'table';
    if (view === 'chart') draw(lines, x0, x1); else table(lines, x0, x1);
  }

  function draw(lines, x0, x1) {
    const W = Math.max(280, plot.clientWidth);
    const narrow = W < 640;
    const M = { l: narrow ? 30 : 40, r: narrow ? 52 : 70, t: 14 };
    const H1 = narrow ? 230 : 320, GAP = 52, H2 = narrow ? 84 : 108, B = 42;
    const H = M.t + H1 + GAP + H2 + B;
    const pw = W - M.l - M.r;
    const X = (t) => M.l + ((t - x0) / Math.max(1, x1 - x0)) * pw;
    const maxV = Math.max(0, ...lines.map((ln) => ln.st.peak));   // 撤票会让线回落：纵轴按这段时间里到过的最高处定
    const yv = niceY(maxV, narrow ? 4 : 5);
    const Y1 = (v) => M.t + H1 - (Math.max(0, v) / yv.top) * H1;
    const obs = observers();
    const yo = niceY(obs.peak, 2);
    const top2 = M.t + H1 + GAP;
    const Y2 = (v) => top2 + H2 - (Math.max(0, v) / yo.top) * H2;
    const { ticks } = ticksX(x0, x1, pw);

    const s = el('svg', { class: 'vg-svg', width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: 'img', tabindex: '0' });
    // 网格和纵轴刻度（压得淡）
    const grid = el('g', { class: 'vg-grid' });
    for (let v = 0; v <= yv.top; v += yv.step) {
      grid.append(el('line', { x1: M.l, x2: M.l + pw, y1: Y1(v), y2: Y1(v) }));
      grid.append(el('text', { x: M.l - 8, y: Y1(v) + 4, class: 'vg-y' }, String(v)));
    }
    for (let v = 0; v <= yo.top; v += yo.step) {
      grid.append(el('line', { x1: M.l, x2: M.l + pw, y1: Y2(v), y2: Y2(v) }));
      grid.append(el('text', { x: M.l - 8, y: Y2(v) + 4, class: 'vg-y' }, String(v)));
    }
    // 横轴刻度：竖的细线穿过两块，标签在最下面（跨天的那一格写日期）
    let lastDay = '';
    for (const t of ticks) {
      const x = X(t);
      grid.append(el('line', { class: 'vg-tick', x1: x, x2: x, y1: M.t, y2: top2 + H2 + 4 }));
      const day = dayOf(t), hm = hmOf(t);
      const daily = hm === '00:00' && (ticks.length < 2 || ticks[1] - ticks[0] >= DAY);
      const label = el('text', { x, y: top2 + H2 + 20, class: 'vg-x' });
      if (daily) label.textContent = day;
      else {
        label.append(el('tspan', { x, dy: 0 }, hm));
        if (day !== lastDay) label.append(el('tspan', { x, dy: 14, class: 'vg-x-day' }, day));
      }
      lastDay = day;
      grid.append(label);
    }
    s.append(grid);
    // 两块的小标题
    s.append(el('text', { x: M.l, y: top2 - 14, class: 'vg-cap' }, tr('observers')));
    // 阶梯线：从第一票的时刻起，流水的每一项上一格或落一格，画到现在
    const step = (st, Yf) => {
      let d = `M${X(x0).toFixed(1)} ${Yf(0).toFixed(1)}`;
      st.t.forEach((t, i) => { d += `H${X(t).toFixed(1)}V${Yf(st.v[i]).toFixed(1)}`; });
      return `${d}H${X(x1).toFixed(1)}`;
    };
    const ink = el('g', { class: 'vg-lines' });
    for (const ln of lines) ink.append(el('path', { d: step(ln.st, Y1), stroke: ln.color, class: 'vg-line' }));
    ink.append(el('path', { d: step(obs, Y2), class: 'vg-line vg-line-obs' }));
    s.append(ink);
    // 末端直接标当前的数：挤在一起时上下错开（最少 15px），线头用一小段同色的短线连过去
    const ends = lines.map((ln) => ({ ln, v: ln.st.last, y: Y1(ln.st.last) })).sort((a, b) => a.y - b.y);
    for (let i = 1; i < ends.length; i++) ends[i].y = Math.max(ends[i].y, ends[i - 1].y + 15);
    const over = ends.length ? ends[ends.length - 1].y - (M.t + H1) : 0;
    if (over > 0) for (const e of ends) e.y -= over;
    for (let i = ends.length - 2; i >= 0; i--) ends[i].y = Math.min(ends[i].y, ends[i + 1].y - 15);
    const tags = el('g', { class: 'vg-ends' });
    for (const e of ends) {
      tags.append(el('path', { d: `M${M.l + pw + 3} ${Y1(e.v)}L${M.l + pw + 10} ${e.y}H${M.l + pw + 15}`, stroke: e.ln.color, class: 'vg-end-key' }));
      tags.append(el('text', { x: M.l + pw + 19, y: e.y + 4, class: 'vg-end' }, String(e.v)));
    }
    tags.append(el('text', { x: M.l + pw + 19, y: Y2(obs.last) + 4, class: 'vg-end vg-end-obs' }, tr('observersEnd', { n: obs.last })));
    s.append(tags);
    // 悬停：竖向参考线和各条线在那一刻的点
    const hover = el('g', { class: 'vg-hover', visibility: 'hidden' });
    hover.append(el('line', { class: 'vg-cross', y1: M.t, y2: top2 + H2 }));
    for (const ln of lines) hover.append(el('circle', { r: 3.5, fill: ln.color, 'data-dot': ln.id }));
    hover.append(el('circle', { r: 3.5, class: 'vg-dot-obs', 'data-dot': '~obs' }));
    s.append(hover);
    const hit = el('rect', { x: M.l, y: M.t, width: pw, height: top2 + H2 - M.t, class: 'vg-hit' });
    s.append(hit);

    const scope = filter.vol ? volSelect.selectedOptions[0].textContent : tr('volAll');
    const now = x1;
    s.setAttribute('aria-label', tr('sr', { scope, time: stamp(now), list: lines.map((ln) => tr('srItem', { name: nameOf(ln.id), n: ln.st.last })).join('、'), n: obs.last }));
    plot.querySelector('svg')?.remove();
    plot.prepend(s);
    svg = s;
    geom = { X, Y1, Y2, x0, x1, M, pw, lines, obs, W, events: [...new Set([...lines.flatMap((l) => l.st.t), ...obs.t])].sort((a, b) => a - b) };
    cursor = -1;
    tip.hidden = true;

    const show = (t) => {
      const x = X(t);
      hover.setAttribute('visibility', 'visible');
      const cross = hover.querySelector('.vg-cross');
      cross.setAttribute('x1', x); cross.setAttribute('x2', x);
      for (const ln of lines) { const c = hover.querySelector(`[data-dot="${ln.id}"]`); c.setAttribute('cx', x); c.setAttribute('cy', Y1(at(ln.st, t))); }
      const co = hover.querySelector('[data-dot="~obs"]'); co.setAttribute('cx', x); co.setAttribute('cy', Y2(at(obs, t)));
      fillTip(t, x, tipY);
    };
    const hide = () => { hover.setAttribute('visibility', 'hidden'); tip.hidden = true; };
    const timeAt = (clientX) => {
      const r = s.getBoundingClientRect();
      const px = Math.min(Math.max(clientX - r.left, M.l), M.l + pw);
      return x0 + ((px - M.l) / pw) * (x1 - x0);
    };
    // 点一下（触屏点一下）把参考线钉住：移出图也不收，点图外面或按 Esc 才收；只是悬停时移出图就收
    const yAt = (clientY) => clientY - s.getBoundingClientRect().top;
    hit.addEventListener('pointermove', (e) => { tipY = yAt(e.clientY); const t = timeAt(e.clientX); if (hold != null) hold = t; show(t); });
    hit.addEventListener('pointerdown', (e) => { tipY = yAt(e.clientY); hold = timeAt(e.clientX); show(hold); });
    hit.addEventListener('pointerleave', () => { if (hold == null) hide(); else show(hold); });
    const away = (e) => { if (!s.isConnected) { document.removeEventListener('pointerdown', away); return; } if (!s.contains(e.target)) { hold = null; hide(); } };
    document.addEventListener('pointerdown', away);
    s.addEventListener('blur', () => { if (hold == null) hide(); });
    if (hold != null) show(Math.min(Math.max(hold, x0), x1));
    s.addEventListener('keydown', (e) => {
      const ev = geom.events;
      if (!ev.length) return;
      const k = { ArrowRight: 1, ArrowLeft: -1, Home: 'home', End: 'end' }[e.key];
      if (k == null) { if (e.key === 'Escape') { hold = null; hide(); } return; }
      e.preventDefault();
      cursor = k === 'home' ? 0 : k === 'end' ? ev.length - 1 : Math.min(ev.length - 1, Math.max(0, (cursor < 0 ? (k > 0 ? -1 : ev.length) : cursor) + k));
      tipY = null;
      show(ev[cursor]);
      const live = document.querySelector('[data-vote-live]');
      if (live) live.textContent = tr('srAt', { time: stamp(ev[cursor]), list: lines.map((ln) => tr('srItem', { name: nameOf(ln.id), n: at(ln.st, ev[cursor]) })).join('、'), n: at(obs, ev[cursor]) });
    });
  }

  /** 悬停纸签：那一刻的时间（北京时间），各条线的票数（数在前、名字在后，同色短线作记号），观测者人数 */
  function fillTip(t, x, y) {
    const { lines, obs, W } = geom;
    tip.replaceChildren();
    tip.append(Object.assign(document.createElement('p'), { className: 'vg-tip-time', textContent: stamp(t) }));
    const rows = document.createElement('ul');
    for (const ln of lines) {
      const li = document.createElement('li');
      li.style.setProperty('--c', ln.color);
      li.append(Object.assign(document.createElement('i'), { className: 'key' }));
      li.append(Object.assign(document.createElement('b'), { textContent: tr('tipVotes', { n: at(ln.st, t) }) }));
      li.append(Object.assign(document.createElement('span'), { textContent: nameOf(ln.id) }));
      rows.append(li);
    }
    const li = document.createElement('li');
    li.className = 'is-obs';
    li.append(Object.assign(document.createElement('i'), { className: 'key' }));
    li.append(Object.assign(document.createElement('b'), { textContent: tr('tipObservers', { n: at(obs, t) }) }));
    li.append(Object.assign(document.createElement('span'), { textContent: tr('observersShort') }));
    rows.append(li);
    tip.append(rows);
    tip.hidden = false;
    const w = tip.offsetWidth;
    const left = x + 14 + w > W ? x - 14 - w : x + 14;
    tip.style.left = `${Math.max(0, left)}px`;
    // 竖直方向：在指针上方，上面放不下就放到指针下面；没有指针（键盘）时贴在顶上
    const h = tip.offsetHeight;
    tip.style.top = `${y == null ? 6 : y - 16 - h >= 0 ? y - 16 - h : y + 16}px`;
  }

  /** 表格：行是时间轴的刻度和「现在」，列是看得到的设计师和观测者人数 */
  function table(lines, x0, x1) {
    const box = $('[data-growth-table]');
    const W = Math.max(280, box.clientWidth || root.clientWidth);
    const { ticks } = ticksX(x0, x1, W - 110);
    const rows = [...ticks.filter((t) => t >= x0), x1];
    const obs = observers();
    const tbl = document.createElement('table');
    const head = document.createElement('tr');
    const th = (text, scope = 'col') => Object.assign(document.createElement('th'), { scope, textContent: text });
    head.append(th(tr('time')));
    for (const ln of lines) {
      const c = th(nameOf(ln.id));
      c.style.setProperty('--c', ln.color);
      c.prepend(Object.assign(document.createElement('i'), { className: 'key' }));
      head.append(c);
    }
    head.append(th(tr('observersShort')));
    const thead = document.createElement('thead');
    thead.append(head);
    const body = document.createElement('tbody');
    rows.forEach((t, i) => {
      const tr_ = document.createElement('tr');
      tr_.append(th(i === rows.length - 1 ? `${tr('now')} · ${stamp(t)}` : stamp(t), 'row'));
      for (const ln of lines) tr_.append(Object.assign(document.createElement('td'), { textContent: at(ln.st, t) }));
      tr_.append(Object.assign(document.createElement('td'), { textContent: at(obs, t) }));
      body.append(tr_);
    });
    tbl.append(thead, body);
    box.replaceChildren(tbl);
  }

  /* ---------- 起步、刷新、改宽 ---------- */
  render();
  load();
  setInterval(() => { if (document.visibilityState === 'visible') load(); }, 60_000);
  // 改宽时重画（只看宽度：重画不改宽度，不会来回触发）
  let raf = 0, width = root.clientWidth;
  new ResizeObserver(() => {
    if (root.clientWidth === width) return;
    width = root.clientWidth;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => { if (status === 'open') render(); });
  }).observe(root);
}
